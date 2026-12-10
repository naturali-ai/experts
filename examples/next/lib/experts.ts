import { createExpertsHandler } from '@naturali/experts-ui/server';

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} (see .env.example).`);
  return value;
};

let handler: ReturnType<typeof createExpertsHandler> | undefined;

// Created on first request so `next build` runs without the env vars.
export const experts = () =>
  (handler ??= createExpertsHandler({
    apiKey: required('NATURALI_API_KEY'),
    projectId: required('NATURALI_PROJECT_ID'),
    sessionSecret: required('EXPERTS_SESSION_SECRET'),
    expertId: required('EXPERTS_EXPERT_ID'),
  }));
