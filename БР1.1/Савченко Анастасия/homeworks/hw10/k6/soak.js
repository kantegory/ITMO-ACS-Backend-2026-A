import { browseCatalog, createUsers, makeReservation, sloThresholds, thinkTime } from "./lib.js";

const PASSWORD = "Load1234!";

export const options = {
  stages: [
    { duration: "2m", target: 20 },
    { duration: __ENV.DURATION || "30m", target: 20 },
    { duration: "1m", target: 0 },
  ],
  thresholds: sloThresholds,
};

export function setup() {
  return { users: createUsers(10, PASSWORD) };
}

export default function (data) {
  browseCatalog();

  if (Math.random() < 0.2) {
    makeReservation(data.users[(__VU - 1) % data.users.length]);
  }

  thinkTime();
}
