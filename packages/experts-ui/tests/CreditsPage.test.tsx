// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Chat,
  Credits,
  CreditsPage,
  ExpertsApp,
  ExpertsProvider,
  useCreditCheckout,
  useCreditPackages,
} from '../src/react/index.js';

type Route = { status: number; body?: unknown };

/** The handler's answers by `METHOD path`; a queue's last answer repeats. */
let routes: Record<string, Route[]>;
let requests: string[];
let assign: ReturnType<typeof vi.fn>;

const ok = (body: unknown, status = 200): Route => ({ status, body });
const refused = (status: number, code: string): Route => ({
  status,
  body: { error: { code, message: `${code} message` } },
});
const balance = (value: string) =>
  ok({ credits: { balance: value, min_balance: '0.00', frozen: false } });
const packages = (...items: Record<string, unknown>[]) => ok({ packages: items });
const SMALL = { id: 'cpkg_small', name: 'Starter', credits: '100.00', price: '49.90', currency: 'BRL' };
const BIG = { id: 'cpkg_big', name: 'Team', credits: '1500.00', price: '1199.00', currency: 'BRL' };
const BUY = 'https://app.example.com/billing';

const respond = (route: Route) =>
  new Response(route.body === undefined ? null : JSON.stringify(route.body), {
    status: route.status,
    headers: { 'Content-Type': 'application/json' },
  });

beforeEach(() => {
  window.history.replaceState(null, '', '/credits');
  requests = [];
  routes = {
    'GET session': [ok({ actor: { id: 'actor_ana', email: 'ana@example.com' } })],
    'GET chat/sessions': [ok({ sessions: [], next_cursor: null })],
    'GET credits': [balance('12.50')],
    'GET credit-packages': [packages(SMALL, BIG)],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${input.replace('/api/experts/', '')}`;
      requests.push(key);
      const queue = routes[key];
      const route = queue && queue.length > 1 ? queue.shift() : queue?.[0];
      return respond(route ?? refused(404, 'NOT_FOUND'));
    }),
  );
  // jsdom does not navigate, and `location.assign` cannot be spied on.
  assign = vi.fn();
  const real = window.location;
  vi.stubGlobal(
    'location',
    new Proxy({} as Location, {
      get: (_target, key) => (key === 'assign' ? assign : real[key as keyof Location]),
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const main = async () => within(await screen.findByRole('main'));

describe('the Credits page', () => {
  it('shows the balance and each package, priced in the person’s language', async () => {
    const { unmount } = render(<ExpertsApp />);
    expect(await screen.findByRole('heading', { name: 'Credits', level: 1 })).toBeTruthy();
    expect(await (await main()).findByText('12.50 credits')).toBeTruthy();
    expect(await (await main()).findByText('Starter')).toBeTruthy();
    expect((await main()).getByText('100.00 credits')).toBeTruthy();
    expect((await main()).getByText('R$49.90')).toBeTruthy();
    expect((await main()).getByText('1,500.00 credits')).toBeTruthy();
    expect((await main()).getByRole('button', { name: 'Buy Team for R$1,199.00' })).toBeTruthy();
    unmount();

    render(<ExpertsApp locale="pt-BR" />);
    expect(await screen.findByRole('heading', { name: 'Créditos', level: 1 })).toBeTruthy();
    expect(await (await main()).findByText('1.500,00 créditos')).toBeTruthy();
    expect((await main()).getByRole('button', { name: /^Comprar Team por R\$\s1\.199,00$/ })).toBeTruthy();
  });

  it('opens the checkout and sends the browser there', async () => {
    const user = userEvent.setup();
    routes['POST credit-packages/cpkg_small/checkouts'] = [
      ok({ checkout_url: 'https://checkout.stripe.com/c/pay/cs_1' }, 201),
    ];
    render(<ExpertsApp />);
    await user.click(await screen.findByRole('button', { name: /^Buy Starter/ }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_1'));
    // Until the browser leaves, nothing else can be bought.
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Buy Team/ }).disabled).toBe(true);
    expect(screen.getByText('Opening…')).toBeTruthy();

    // Back from Stripe, the browser may show the page as it was left.
    act(() => void window.dispatchEvent(new Event('pageshow')));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Buy Team/ }).disabled).toBe(false);
  });

  it('keeps the page and shows naturali’s error when the checkout does not open', async () => {
    const user = userEvent.setup();
    routes['POST credit-packages/cpkg_small/checkouts'] = [refused(409, 'STRIPE_CHECKOUT_REFUSED')];
    render(<ExpertsApp />);
    await user.click(await screen.findByRole('button', { name: /^Buy Starter/ }));
    const alert = await (await main()).findByRole('alert');
    expect(alert.textContent).toContain('STRIPE_CHECKOUT_REFUSED message');
    expect(alert.textContent).toContain('Nothing was charged');
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /^Buy Starter/ }).disabled).toBe(false);
  });

  it('says in the person’s language that a package left the shelf, and reads the list again', async () => {
    const user = userEvent.setup();
    routes['GET credit-packages'] = [packages(SMALL, BIG), packages(BIG)];
    routes['POST credit-packages/cpkg_small/checkouts'] = [refused(409, 'CREDIT_PACKAGE_ARCHIVED')];
    render(<ExpertsApp locale="pt-BR" components={{ Credits: null }} />);
    await user.click(await screen.findByRole('button', { name: /^Comprar Starter/ }));
    expect((await (await main()).findByRole('alert')).textContent).toContain(
      'Este pacote não está mais à venda.',
    );
    await waitFor(() => expect(screen.queryByText('Starter')).toBeNull());
    expect(screen.getByText('Team')).toBeTruthy();
  });

  it('says that nothing is on sale, that the packages could not be read, or that there are no credits', async () => {
    routes['GET credit-packages'] = [packages()];
    const first = render(<ExpertsApp />);
    expect(await (await main()).findByText('No credits are on sale right now.')).toBeTruthy();
    expect((await main()).getByText('12.50 credits')).toBeTruthy();
    first.unmount();

    routes['GET credit-packages'] = [refused(502, 'CREDITS_UNAVAILABLE')];
    const second = render(<ExpertsApp />);
    expect(await (await main()).findByText('The packages could not be loaded. Try again later.')).toBeTruthy();
    second.unmount();

    routes = { 'GET session': routes['GET session']!, 'GET chat/sessions': routes['GET chat/sessions']! };
    render(<ExpertsApp />);
    expect(await (await main()).findByText('This app does not use credits.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Buy/ })).toBeNull();
  });

  it('moves with `paths.credits`', async () => {
    window.history.replaceState(null, '', '/app/credits');
    render(<ExpertsApp paths={{ credits: '/app/credits' }} />);
    expect(await screen.findByRole('heading', { name: 'Credits', level: 1 })).toBeTruthy();
    expect((await screen.findByRole('link', { name: 'Buy credits' })).getAttribute('href')).toBe(
      '/app/credits',
    );
  });

  it('takes the app’s own page or packages', async () => {
    const first = render(
      <ExpertsApp components={{ CreditPackages: () => <p>Talk to sales</p> }} />,
    );
    expect(await (await main()).findByText('Talk to sales')).toBeTruthy();
    expect((await main()).getByText('12.50 credits')).toBeTruthy();
    expect(screen.queryByText('Starter')).toBeNull();
    first.unmount();

    render(<ExpertsApp components={{ CreditsPage: () => <p>My own page</p> }} />);
    expect(await (await main()).findByText('My own page')).toBeTruthy();
  });

  it('renders inside a shell of the app’s own', async () => {
    render(
      <ExpertsProvider>
        <CreditsPage />
      </ExpertsProvider>,
    );
    expect(await screen.findByText('Starter')).toBeTruthy();
  });
});

describe('the buy link', () => {
  it('goes to the Credits page inside the app when the project sells packages', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/');
    render(<ExpertsApp />);
    const link = await screen.findByRole('link', { name: 'Buy credits' });
    expect(link.getAttribute('href')).toBe('/credits');
    await user.click(link);
    expect(window.location.pathname).toBe('/credits');
    expect(await screen.findByRole('heading', { name: 'Credits', level: 1 })).toBeTruthy();
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('is the app’s `buyCreditsUrl` when set, without reading the packages', async () => {
    window.history.replaceState(null, '', '/');
    render(<ExpertsApp buyCreditsUrl={BUY} />);
    expect((await screen.findByRole('link', { name: 'Buy credits' })).getAttribute('href')).toBe(BUY);
    expect(requests).not.toContain('GET credit-packages');
  });

  it('is not there when nothing is on sale, or the app leaves the page out', async () => {
    window.history.replaceState(null, '', '/');
    routes['GET credit-packages'] = [packages()];
    const { unmount } = render(<ExpertsApp />);
    await screen.findByText('12.50 credits');
    await waitFor(() => expect(requests).toContain('GET credit-packages'));
    expect(screen.queryByRole('link', { name: 'Buy credits' })).toBeNull();
    unmount();

    routes['GET credit-packages'] = [packages(SMALL)];
    window.history.replaceState(null, '', '/credits');
    render(<ExpertsApp components={{ CreditsPage: null }} />);
    expect(await screen.findByLabelText('Message')).toBeTruthy();
    await screen.findByText('12.50 credits');
    expect(screen.queryByRole('link', { name: 'Buy credits' })).toBeNull();
  });

  it('is not there in a shell of the app’s own, which may have no Credits page', async () => {
    render(
      <ExpertsProvider>
        <Credits />
      </ExpertsProvider>,
    );
    await screen.findByText('12.50 credits');
    expect(screen.queryByRole('link')).toBeNull();
  });

  const refuseTurn = () => {
    routes['GET chat/sessions/sess_ana/messages'] = [ok({ messages: [] })];
    routes['GET chat/session'] = [ok({ session: { id: 'sess_ana', status: 'open' } })];
    routes['POST chat/sessions/sess_ana/messages'] = [refused(402, 'ACTOR_SPEND_UNPAYABLE')];
  };

  it('follows the out-of-credits refusal by the same rule', async () => {
    const user = userEvent.setup();
    refuseTurn();
    for (const [buyCreditsUrl, sold, href] of [
      [undefined, true, '/credits'],
      [BUY, true, BUY],
      [undefined, false, null],
    ] as const) {
      window.history.replaceState(null, '', '/?session=sess_ana');
      routes['GET credit-packages'] = [sold ? packages(SMALL) : packages()];
      const { unmount } = render(<ExpertsApp buyCreditsUrl={buyCreditsUrl} />);
      await user.type(await screen.findByLabelText('Message'), 'Hi{Enter}');
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toContain('You are out of credits.');
      if (href) {
        expect((await within(alert).findByRole('link')).getAttribute('href')).toBe(href);
      } else {
        expect(within(alert).queryByRole('link')).toBeNull();
      }
      unmount();
    }
  });

  it('is only the one a standalone chat is given', async () => {
    const user = userEvent.setup();
    refuseTurn();
    render(<Chat />);
    await user.type(await screen.findByLabelText('Message'), 'Hi{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe('You are out of credits.');
    expect(requests).not.toContain('GET credit-packages');
  });
});

describe('the hooks', () => {
  const Shop = () => {
    const { status, enabled, packages: sold } = useCreditPackages();
    const { open, opening, error } = useCreditCheckout();
    return (
      <div>
        <p>{`${status} ${enabled} ${sold.map((item) => item.name).join(',')}`}</p>
        <p>{`opening ${opening}`}</p>
        <p>{`error ${error?.code}`}</p>
        <button type="button" onClick={() => void open('cpkg_big')}>
          Go
        </button>
      </div>
    );
  };

  it('serve a screen of the app’s own', async () => {
    const user = userEvent.setup();
    routes['POST credit-packages/cpkg_big/checkouts'] = [
      refused(409, 'STRIPE_ACCOUNT_NOT_ACTIVE'),
      ok({ checkout_url: 'https://checkout.stripe.com/c/pay/cs_2' }, 201),
    ];
    render(
      <ExpertsProvider>
        <Shop />
      </ExpertsProvider>,
    );
    expect(await screen.findByText('ready true Starter,Team')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Go' }));
    expect(await screen.findByText('error STRIPE_ACCOUNT_NOT_ACTIVE')).toBeTruthy();
    expect(screen.getByText('opening null')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Go' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_2'));
    expect(screen.getByText('opening cpkg_big')).toBeTruthy();
    expect(screen.getByText('error undefined')).toBeTruthy();
  });

  it('answer that the handler serves no credits', async () => {
    delete routes['GET credit-packages'];
    render(
      <ExpertsProvider>
        <Shop />
      </ExpertsProvider>,
    );
    expect(await screen.findByText(/^ready false/)).toBeTruthy();
  });
});
