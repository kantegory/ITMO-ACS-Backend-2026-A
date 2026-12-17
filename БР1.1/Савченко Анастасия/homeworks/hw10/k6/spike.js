import { browseCatalog, sloThresholds, thinkTime } from "./lib.js";

export const options = {
  stages: [
    { duration: "30s", target: 5 },
    { duration: "10s", target: 150 },
    { duration: "1m", target: 150 },
    { duration: "10s", target: 5 },
    { duration: "1m", target: 5 },
    { duration: "10s", target: 0 },
  ],
  thresholds: {
    http_req_failed: sloThresholds.http_req_failed,
    "http_req_duration{type:catalog}": ["p(95)<1000"],
  },
};

export default function () {
  browseCatalog();
  thinkTime(0.5, 1.5);
}
