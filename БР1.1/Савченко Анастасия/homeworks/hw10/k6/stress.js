import { browseCatalog, createUsers, login, makeReservation, sloThresholds } from "./lib.js";

const PASSWORD = "Load1234!";

export const options = {
  scenarios: {
    stress: {
      executor: "ramping-arrival-rate",
      startRate: 5,
      timeUnit: "1s",
      preAllocatedVUs: 50,
      maxVUs: 300,
      stages: [
        { duration: "1m", target: 20 },
        { duration: "1m", target: 40 },
        { duration: "1m", target: 60 },
        { duration: "1m", target: 80 },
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

  if (action < 0.8) {
    browseCatalog();
  } else if (action < 0.95) {
    makeReservation(user);
  } else {
    login(user.email, user.password);
  }
}
