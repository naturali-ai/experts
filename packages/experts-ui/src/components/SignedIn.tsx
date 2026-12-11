'use client';

import type { ReactNode } from 'react';
import { useExperts } from '../react/index.js';

/** Renders its children only while a person is signed in. */
export const SignedIn = (props: { children?: ReactNode }) =>
  useExperts().auth.status === 'signed-in' ? <>{props.children}</> : null;

/** Renders its children only once nobody is signed in. */
export const SignedOut = (props: { children?: ReactNode }) => {
  const { status } = useExperts().auth;
  return status === 'signed-out' || status === 'code-sent' ? <>{props.children}</> : null;
};
