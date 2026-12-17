import { browseCatalog, createUsers, login, makeReservation, sloThresholds, thinkTime } from "./lib.js";

const PASSWORD = "Load1234!";

export const options = {
  scenarios: {
    browse: {
      executor: "ramping-vus",
      exec: "browse",
      startVUs: 0,
      stages: [
        { duration: "1m", target: 30 },
        { duration: "3m", target: 30 },
        { duration: "30s", target: 0 },
      ],
    },
    booking: {
      executor: "constant-arrival-rate",
      exec: "booking",
      rate: 3,
      timeUnit: "1s",
      duration: "4m",
      startTime: "30s",
      preAllocatedVUs: 10,
      maxVUs: 30,
    },
    auth: {
      executor: "constant-arrival-rate",
      exec: "auth",
      rate: 1,
      timeUnit: "1s",
      duration: "4m",
      startTime: "30s",
      preAllocatedVUs: 5,
      maxVUs: 20,
    },
  },
  thresholds: sloThresholds,
};

export function setup() {
  return { users: createUsers(20, PASSWORD) };
}

export function browse() {
  browseCatalog();
  thinkTime();
}

export function booking(data) {
  makeReservation(data.users[Math.floor(Math.random() * data.users.length)]);
}

export function auth(data) {
  const user = data.users[Math.floor(Math.random() * data.users.length)];
  login(user.email, user.password);
}
