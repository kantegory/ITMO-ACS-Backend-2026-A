import { sleep } from 'k6';

export function waitForCart(customer) {
  const q = client('fixtures', customer.token, 'sync');
  for (let n = 0; n < 15; n++) {
    if (empty(q('GET /cart', x => Array.isArray(x.items)))) return;
    sleep(0.2);
  }
  throw new Error('Cart still non-empty after order.created');
}
import { client } from './client.js';

const uid = x => Number.isSafeInteger(x.id) && x.id > 0;
const list = x => Array.isArray(x) && x.every(uid);
const single = (x, id, qty) => x.items.length === 1 && uid(x.items[0]) &&
  x.items[0].carpet.id === id && x.items[0].quantity === qty;
const empty = x => x.items.length === 0;
const noBody = x => x === null;
const reviews = (q, id) => q('GET /carpets/{id}/reviews', list, null, {id});
const add = (q, id) => q('POST /cart/items', x => single(x, id, 1),
  {carpet_id: id, quantity: 1}).items[0].id;
const order = (q, user) => q('POST /orders', x => uid(x) && x.status === 'PENDING' &&
  x.user.id === user && x.items.length === 1, {address: 'K6 local test'});
const cancel = (q, id) => q('POST /orders/{id}/cancel',
  x => x.id === id && x.status === 'CANCELED', {}, {id});

function catalog(q, filter) {
  const page = q('GET /carpets', x => x.total > 0 && list(x.items) && x.items.length > 0,
    null, {}, filter);
  const id = page.items[0].id;
  q('GET /carpets/{id}', x => x.id === id && x.shape === 'RECTANGLE', null, {id});
  return id;
}

export function prepare(slot = 1) {
  const q = client('fixtures', '', 'setup');
  const carpet = q('GET /carpets', x => x.items.length > 0 && uid(x.items[0]) &&
    x.items[0].stock >= 3).items[0];
  function buyer(role) {
    const email = role + '-' + slot + '-' + __ENV.HW10_SANDBOX + '@example.com';
    const password = 'Test9!' + __ENV.HW10_SANDBOX;
    const x = q('POST /auth/register', x => uid(x.user) && !!x.token,
      {email, password, first_name:'Local', last_name:'Buyer'});
    return {email, password, id:x.user.id, token:x.token, issued:Date.now()};
  }
  const customer = buyer('customer');
  const reviewer = buyer('reviewer');
  const seed = client('fixtures', reviewer.token, 'setup');
  add(seed, carpet.id);
  const purchase = order(seed, reviewer.id);
  return {customer, reviewer, carpet, purchase:purchase.id};
}

export function cleanup({reviewer, purchase, carpet, customer}) {
  const q = client('fixtures', reviewer.token, 'teardown');
  cancel(q, purchase);
  q('GET /carpets/{id}', x => x.stock === carpet.stock, null, {id:carpet.id});
  q('GET /carpets/{id}/reviews', x => list(x) && !x.length, null, {id:carpet.id});
  client('fixtures', customer.token, 'teardown')('GET /cart', empty);
}

const journeys = {
  browse(q) {
    q('GET /categories', x => list(x) && x.length > 0);
    reviews(q, catalog(q, '?limit=10&offset=0'));
  },
  search(q) {
    const id = catalog(q, '?shape=RECTANGLE&limit=5');
    q('GET /carpets/{id}/images', list, null, {id});
  },
  account(q, {customer}) {
    const {email, password, id} = customer;
    const login = q('POST /auth/login', x => !!x.token && x.user.id === id, {email, password});
    q.token = login.token;
    q('GET /users/me', x => x.id === id && x.email === email);
  },
  editCart(q, {carpet}) {
    const item_id = add(q, carpet.id);
    const updated = x => single(x, carpet.id, 2) && x.items[0].id === item_id;
    q('PATCH /cart/items/{item_id}', updated, {quantity:2}, {item_id});
    q('GET /cart', updated);
    q('DELETE /cart/items/{item_id}', empty, null, {item_id});
  },
  checkout(q, {carpet, customer}) {
    add(q, carpet.id);
    q('GET /cart', x => single(x, carpet.id, 1));
    const {id} = order(q, customer.id);
    q('GET /orders/{id}', x => x.id === id && x.status === 'PENDING' &&
      x.items[0].carpet.id === carpet.id, null, {id});
    cancel(q, id);
  },
  history(q, {customer}) {
    q('GET /users/me/orders', x => list(x) && x.every(o => o.user.id === customer.id));
  },
  readReviews(q, {carpet}) { reviews(q, carpet.id); },
  writeReview(q, {carpet}) {
    const review = q('POST /carpets/{id}/reviews', x => uid(x) && Number(x.rating) === 5 &&
      Number(x.carpet.id) === carpet.id, {rating:5, comment:'K6 local'}, {id:carpet.id});
    q('DELETE /carpets/{carpet_id}/reviews/{review_id}', noBody, null,
      {carpet_id:carpet.id, review_id:review.id});
  },
};

export function runJourney(name, data) {
  const publicRead = ['account','browse','search','readReviews'].includes(name);
  const token = publicRead ? '' : (name === 'writeReview' ? data.reviewer : data.customer).token;
  const q = client(name, token);
  journeys[name](q, data);
  q.finish();
}

// The demo issues five-minute access tokens. Each VU and teardown have separate data.
export function renewSessions(data) {
  for (const user of [data.customer, data.reviewer]) {
    if (Date.now() - user.issued < 240000) continue;
    const login = client('fixtures', '', 'renew');
    const result = login('POST /auth/login', x => !!x.token && x.user.id === user.id,
      {email:user.email, password:user.password});
    user.token = result.token;
    user.issued = Date.now();
  }
}
