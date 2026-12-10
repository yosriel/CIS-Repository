const fs = require('node:fs');
const http = require('node:http');
const inspector = require('node:inspector');
const { crearApp } = require('../../back/dist/aplicacion');
const server = http.createServer(crearApp());
const session = new inspector.Session();
session.connect();
const output = __dirname;
const port = 43129;
function post(method, params = {}) {
  return new Promise((resolve, reject) => session.post(method, params, (error, result) => error ? reject(error) : resolve(result)));
}
function getHealth() {
  return new Promise((resolve, reject) => {
    const request = http.get(`http://127.0.0.1:${port}/health`, (response) => {
      response.resume(); response.on('end', () => resolve(response.statusCode));
    });
    request.on('error', reject);
  });
}
(async () => {
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  await post('Profiler.enable'); await post('Profiler.start');
  const started = Date.now();
  const statuses = [];
  for (let i = 0; i < 80; i++) statuses.push(await getHealth());
  const elapsed = Date.now() - started;
  const { profile } = await post('Profiler.stop'); await post('Profiler.disable');
  fs.writeFileSync(`${output}/perfil-local.cpuprofile`, JSON.stringify(profile));
  fs.writeFileSync(`${output}/perfil-local-meta.json`, JSON.stringify({ scope: 'Node local, GET /health, sin DB', requests: statuses.length, success: statuses.filter((s) => s === 200).length, errors: statuses.filter((s) => s !== 200).length, elapsed_ms: elapsed, profile: 'perfil-local.cpuprofile', production_touched: false }, null, 2) + '\n');
  server.close(); session.disconnect();
})().catch((error) => { console.error(error.message); process.exitCode = 1; server.close(); });
