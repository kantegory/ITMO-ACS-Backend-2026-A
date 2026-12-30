import { prepare, runJourney, cleanup } from '../scenarios/journeys.js';
import { thresholdsFor } from '../config/thresholds.js';
const model = JSON.parse(open('../traffic.json'));
const thresholds = {...thresholdsFor('smoke'), checks:['rate==1'], shop_requests:['count==100']};
for (const j of model.journeys)
  thresholds['shop_requests{journey:' + j.name + '}'] = ['count==' + j.runs * j.steps.length];
export const options = {vus:1, iterations:1, maxRedirects:0, thresholds};
export function setup() { return prepare(); }
export default function(data) {
  for (const j of model.journeys)
    for (let n = 0; n < j.runs; n++) runJourney(j.name, data);
}
export function teardown(data) { cleanup(data); }
