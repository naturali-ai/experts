// `up` makes what the example needs in the project; `down` deletes all of it.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../.poc/', import.meta.url));
const key = process.env.NATURALI_API_KEY ?? process.env.NATURALI_TOKEN;
const project = process.env.NATURALI_PROJECT_ID;
if (!key || !project) throw new Error('Set NATURALI_API_KEY and NATURALI_PROJECT_ID.');
const base = `https://api.naturali.ai/v1/projects/${project}`;

const api = async (method, path, body) => {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
};

const made = [];
const save = () => writeFile(`${dir}made.json`, JSON.stringify(made, null, 2));
const make = async (path, body) => {
  const resource = await api('POST', path, body);
  made.push(`${path}/${resource.id}`);
  await save();
  return resource;
};

const up = async () => {
  await mkdir(dir, { recursive: true });
  const name = `host-poc-${Date.now().toString(36)}`;
  const fn = await make('/functions', {
    name,
    source: 'export default ({ name, actor_id }) => ({ greeting: `Hello, ${name}`, actor_id });',
  });
  const greet = await make('/tools', {
    name: name.replaceAll('-', '_'),
    type: 'http',
    description: 'Greets by name.',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', maxLength: 80 }, actor_id: { type: 'string' } },
      required: ['name'],
      additionalProperties: false,
    },
    // The person's id comes from the call's context, never from the screen.
    preset_parameters: { actor_id: '{{context:actor_id}}' },
    execute: { url: fn.url, method: 'POST', auth: { type: 'tool_assertion' } },
  });
  const tools = await make('/policies', {
    name: `${name}-tools`,
    document: {
      statement: [{ effect: 'Allow', action: ['tools:CallTool'], resource: [greet.srn] }],
    },
  });
  const playbook = await make('/playbooks', {
    name,
    policy_ids: [tools.id],
    definition: {
      subject: { per: 'actor' },
      instructions: 'Ask for the name only when the person wants to register.',
      nodes: [
        {
          id: 'person',
          title: 'You',
          kind: 'collect',
          final: true,
          inputs: [
            { name: 'name', schema: { type: 'string', title: 'Name' }, required: true, source: 'manual' },
          ],
        },
      ],
    },
  });
  const expert = await make('/experts', {
    name,
    instructions: 'You are a test assistant. Do exactly what the person asks, in plain text.',
    model: 'claude-haiku-5.5',
    entry_playbook_id: playbook.id,
  });
  const email = `${name}@example.com`;
  const code = String(Math.floor(100000 + Math.random() * 900000));
  await make('/actor-auth/static-codes', { email, code });
  await writeFile(`${dir}person.json`, JSON.stringify({ email, code }));
  await writeFile(
    `${dir}apps.json`,
    JSON.stringify(
      [
        {
          id: name,
          title: 'Hosted Expert',
          hosts: ['poc.localhost'],
          public_url: 'http://localhost:4200',
          project_id: project,
          expert_id: expert.id,
          tools: { greet: greet.id },
          tools_policy_id: tools.id,
        },
      ],
      null,
      2,
    ),
  );
  console.info(`Expert ${expert.id}: ${expert.status}`);
};

const down = async () => {
  const { email } = JSON.parse(await readFile(`${dir}person.json`, 'utf8').catch(() => '{}'));
  if (email) {
    const { data } = await api('GET', `/actors?external_id=${encodeURIComponent(`email:${email}`)}`);
    // The filter is checked again: a wrong one would delete another person.
    for (const actor of data.filter((item) => item.external_id === `email:${email}`)) {
      await api('DELETE', `/actors/${actor.id}`);
      console.info(`Deleted ${actor.id}`);
    }
  }
  const paths = JSON.parse(await readFile(`${dir}made.json`, 'utf8'));
  const left = [];
  for (const path of paths.reverse()) {
    try {
      await api('DELETE', path);
      console.info(`Deleted ${path}`);
    } catch (error) {
      left.unshift(path);
      console.error(error.message);
    }
  }
  if (left.length) {
    await writeFile(`${dir}made.json`, JSON.stringify(left, null, 2));
    process.exitCode = 1;
  } else await rm(dir, { recursive: true });
};

const commands = { up, down };
const command = commands[process.argv[2]];
if (!command) throw new Error('Run `fixtures up` or `fixtures down`.');
await command();
