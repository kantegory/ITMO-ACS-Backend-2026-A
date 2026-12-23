import { browseCatalog, createUsers, makeReservation, sloThresholds, thinkTime } from "../../../homeworks/hw10/k6/lib.js";

const PASSWORD = "Load1234!";

export const options = {
  scenarios: {
    soak: {
      executor: "constant-vus",
      vus: 40,
      duration: "30m",
    },
  },
  thresholds: sloThresholds,
};

export function setup() {
  return { users: createUsers(10, PASSWORD) };
}

export default function (data) {
  const user = data.users[Math.floor(Math.random() * data.users.length)];

  if (Math.random() < 0.85) {
    browseCatalog();
  } else {
    makeReservation(user);
  }

  thinkTime(1, 2);
}
