import http from "k6/http";
import { check } from "k6";
import { BASE_URL, browseCatalog, createUsers, login, makeReservation, sloThresholds, thinkTime } from "./lib.js";

const PASSWORD = "Load1234!";

export const options = {
  vus: 2,
  duration: "30s",
  thresholds: {
    ...sloThresholds,
    http_req_failed: ["rate==0"],
  },
};

export function setup() {
  return { users: createUsers(2, PASSWORD) };
}

export default function (data) {
  const user = data.users[(__VU - 1) % data.users.length];

  const health = http.get(`${BASE_URL}/health`, { tags: { type: "health" } });
  check(health, { "health 200": (r) => r.status === 200 });

  browseCatalog();
  makeReservation(user);
  login(user.email, user.password);

  thinkTime();
}
