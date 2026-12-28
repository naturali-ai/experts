// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignIn } from '../src/react/index.js';

type Route = { status: number; body?: unknown; headers?: Record<string, string>; wait?: Promise<void> };

let routes: Record<string, Route[]>;
let requests: { path: string; method: string; body: unknown }[];

const respond = (route: Route) =>
  new Response(route.body === undefined ? null : JSON.stringify(route.body), {
    status: route.status,
    headers: {
      ...(route.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...route.headers,
    },
  });

beforeEach(() => {
  requests = [];
  routes = { 'GET session': [{ status: 200, body: { actor: null } }] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = input.replace('/api/experts/', '');
      requests.push({
        path,
        method,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      });
      const route = routes[`${method} ${path}`]?.shift();
      if (!route) throw new Error(`unexpected ${method} ${path}`);
      await route.wait;
      return respond(route);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const invalidToken = {
  status: 401,
  body: { error: { code: 'INVALID_TOKEN', message: 'The code is wrong.' } },
};

describe('<SignIn/>', () => {
  it('signs a person in by email and code, then out', async () => {
    const user = userEvent.setup();
    const onSignedIn = vi.fn();
    routes['POST sign-in/code'] = [{ status: 204 }];
    routes['POST sign-in/verify'] = [invalidToken, { status: 200, body: { actor: { id: 'actor_ana' } } }];
    routes['POST sign-out'] = [{ status: 204 }];
    render(<SignIn onSignedIn={onSignedIn} />);

    await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Email me a code' }));

    expect(
      await screen.findByText('We sent a code to ana@example.com. It expires in 10 minutes.'),
    ).toBeTruthy();
    await user.type(screen.getByLabelText('Code'), '000000');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'That code is wrong or was already used. Check the email and try again.',
    );

    await user.clear(screen.getByLabelText('Code'));
    await user.type(screen.getByLabelText('Code'), '482913');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('You are signed in.')).toBeTruthy();
    expect(onSignedIn).toHaveBeenCalledWith({ id: 'actor_ana' });
    expect(screen.queryByRole('alert')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByLabelText('Email')).toBeTruthy();

    expect(requests.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET session',
      'POST sign-in/code',
      'POST sign-in/verify',
      'POST sign-in/verify',
      'POST sign-out',
    ]);
    expect(requests[1]?.body).toEqual({ email: 'ana@example.com' });
    expect(requests[3]?.body).toEqual({ email: 'ana@example.com', code: '482913' });
  });

  it('shows the signed-in state for an existing session', async () => {
    routes['GET session'] = [{ status: 200, body: { actor: { id: 'actor_ana' } } }];
    render(<SignIn />);
    expect(await screen.findByText('You are signed in.')).toBeTruthy();
  });

  it('keeps waiting for a session naturali could not check, without the form', async () => {
    let answer = () => {};
    routes['GET session'] = [
      {
        status: 503,
        headers: { 'Retry-After': '0' },
        body: { error: { code: 'SESSION_UNAVAILABLE', message: 'Try again shortly.' } },
      },
      {
        status: 200,
        body: { actor: { id: 'actor_ana' } },
        wait: new Promise((resolve) => {
          answer = resolve;
        }),
      },
    ];
    render(<SignIn />);

    await waitFor(() => expect(requests).toHaveLength(2));
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.getByText('Loading…')).toBeTruthy();
    answer();
    expect(await screen.findByText('You are signed in.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the form when the session is refused', async () => {
    routes['GET session'] = [
      { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Sign in.' } } },
    ];
    render(<SignIn />);
    expect(await screen.findByLabelText('Email')).toBeTruthy();
    expect(requests).toHaveLength(1);
  });

  it('takes overriding strings and error messages', async () => {
    const user = userEvent.setup();
    routes['POST sign-in/code'] = [
      { status: 429, body: { error: { code: 'QUOTA_EXCEEDED', message: 'Too many.' } } },
    ];
    render(
      <SignIn
        messages={{ emailLabel: 'Your email', sendCode: 'Send' }}
        errorMessages={{ QUOTA_EXCEEDED: 'Slow down.' }}
      />,
    );
    await user.type(await screen.findByLabelText('Your email'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Slow down.');
  });

  it('says an address may not sign in', async () => {
    const user = userEvent.setup();
    routes['POST sign-in/code'] = [
      { status: 403, body: { error: { code: 'EMAIL_NOT_ALLOWED', message: 'raw' } } },
    ];
    render(<SignIn />);
    await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Email me a code' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This email address does not have access. Use another one or ask for access.',
    );
    expect(screen.getByLabelText('Email')).toBeTruthy();
  });

  it('falls back to the default message for an unknown code', async () => {
    const user = userEvent.setup();
    routes['POST sign-in/code'] = [
      { status: 500, body: { error: { code: 'SOMETHING_ELSE', message: 'raw' } } },
    ];
    render(<SignIn />);
    await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Email me a code' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Something went wrong. Try again.');
  });

  it('goes back to the address step and resends a code', async () => {
    const user = userEvent.setup();
    routes['POST sign-in/code'] = [{ status: 204 }, { status: 204 }];
    render(<SignIn />);
    await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Email me a code' }));
    await user.click(await screen.findByRole('button', { name: 'Send a new code' }));
    await waitFor(() => expect(requests.filter((r) => r.path === 'sign-in/code')).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: 'Use another email' }));
    expect(await screen.findByLabelText('Email')).toBeTruthy();
  });

  it('offers only the providers when email is off, and shows a returned error', async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    const replaceState = vi.spyOn(window.history, 'replaceState').mockImplementation(() => undefined);
    vi.stubGlobal('location', {
      href: 'http://localhost/app?session=s_1&sign_in_error=OAUTH_DENIED',
      pathname: '/app',
      search: '?session=s_1',
      assign,
    });
    routes['GET session'] = [
      {
        status: 200,
        body: { actor: null, sign_in: { email: false, providers: [{ id: 'x', name: 'X' }] } },
      },
    ];
    render(<SignIn />);

    const button = await screen.findByRole('button', { name: 'Continue with X' });
    expect(screen.queryByLabelText('Email')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe(
      'Sign-in was not authorized. Try again when you are ready.',
    );
    expect(String(replaceState.mock.calls[0]?.[2])).toBe('http://localhost/app?session=s_1');
    await user.click(button);
    expect(assign).toHaveBeenCalledWith('/api/experts/sign-in/oauth/x?next=%2Fapp%3Fsession%3Ds_1');
  });
});
