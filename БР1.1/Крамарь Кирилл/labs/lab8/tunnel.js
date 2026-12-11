// Route the external generator through the SSH forward, preserving the TLS name.
import run, { options as original, setup } from './load.js';
export { setup };
export default run;
export const options = { ...original, hosts: { '90.156.214.237:443': __ENV.TUNNEL_ENDPOINT } };
