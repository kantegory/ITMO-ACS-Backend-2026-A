import { browseCatalog, createUsers, login, makeReservation, sloThresholds } from "../../../homeworks/hw10/k6/lib.js";

const PASSWORD = "Load1234!";

export const options = {
  scenarios: {
    hpa: {
      executor: "ramping-arrival-rate",
      startRate: 5,
      timeUnit: "1s",
      preAllocatedVUs: 50,
      maxVUs: 400,
      stages: [
        { duration: "2m", target: 30 },
        { duration: "4m", target: 30 },
        { duration: "2m", target: 60 },
        { duration: "4m", target: 60 },
        { duration: "1m", target: 0 },
      ],
    },
  },
  thresholds: Object.fromEntries(
    Object.entries(sloThresholds).map(([name, rules]) => [name, rules.map((threshold) => ({ threshold, abortOnFail: false }))])
  ),
};

export function setup() {
  return { users: createUsers(20, PASSWORD) };
}

export default function (data) {
  const user = data.users[Math.floor(Math.random() * data.users.length)];
  const action = Math.random();

  if (action < 0.75) {
    browseCatalog();
  } else if (action < 0.9) {
    makeReservation(user);
  } else {
    login(user.email, user.password);
  }
}
