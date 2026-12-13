/**
 * k6 load test: board loading (main metric), board search and "my tasks".
 *   BASE_URL (default http://localhost:3000), VUS (20), DURATION (30s)
 *   k6 run perf/k6/board-load.js
 * Requires the perf seed: npm run db:seed:perf -w @trello/api
 */
import http from 'k6/http';
import { check, fail } from 'k6';
import { Trend } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://localhost:3000';
// Optional: tasks per column (e.g. 500 = whole board) to isolate the effect of pagination.
const LIMIT = __ENV.BOARD_LIMIT ? `?limit=${__ENV.BOARD_LIMIT}` : '';
const boardLoad = new Trend('board_load', true);
const boardSearch = new Trend('board_search', true);
const myTasks = new Trend('my_tasks', true);

export const options = {
  vus: Number(__ENV.VUS || 20),
  duration: __ENV.DURATION || '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    board_load: ['p(95)<500'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
};

export function setup() {
  const res = http.post(
    `${BASE}/api/auth/login`,
    JSON.stringify({ email: 'perf0@demo.dev', password: 'Demo1234!' }),
    {
      headers: { 'Content-Type': 'application/json' },
    },
  );
  if (res.status !== 200) fail(`login failed: ${res.status}`);
  const cookie = res.cookies.access_token[0].value;
  const projects = http
    .get(`${BASE}/api/projects`, { cookies: { access_token: cookie } })
    .json('projects');
  const project = projects.find((p) => p.name === 'Perf Board');
  if (!project) fail('Perf Board not found — run the perf seed');
  return { cookie, projectId: project.id };
}

export default function (data) {
  const params = { cookies: { access_token: data.cookie }, headers: { 'Accept-Encoding': 'gzip' } };

  const board = http.get(`${BASE}/api/projects/${data.projectId}/board${LIMIT}`, params);
  check(board, { 'board 200': (r) => r.status === 200 });
  boardLoad.add(board.timings.duration);

  const search = http.get(`${BASE}/api/projects/${data.projectId}/board?q=payment`, params);
  check(search, { 'search 200': (r) => r.status === 200 });
  boardSearch.add(search.timings.duration);

  const mine = http.get(`${BASE}/api/me/tasks?status=all&page=2&pageSize=20`, params);
  check(mine, { 'my tasks 200': (r) => r.status === 200 });
  myTasks.add(mine.timings.duration);
}
