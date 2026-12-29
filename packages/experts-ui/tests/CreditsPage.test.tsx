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
  useCreditHistory,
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
const packages = (...items: Record<string, unknown>[]) => ok({ packages: items, may_buy: true });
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

  it('sells a group’s credits, naming it, to those who may buy for it', async () => {
    const group = { id: 'agrp_bakery', name: 'Bakery' };
    routes['GET session'] = [ok({ actor: { id: 'actor_ana', email: 'ana@example.com', group } })];
    const { unmount } = render(<ExpertsApp />);
    expect(await (await main()).findByRole('heading', { name: 'Buy credits for Bakery' })).toBeTruthy();
    expect((await main()).getByRole('heading', { name: 'Balance of Bakery' })).toBeTruthy();
    expect((await main()).getByRole('button', { name: /^Buy Starter/ })).toBeTruthy();
    unmount();

    routes['GET credit-packages'] = [ok({ packages: [], may_buy: false })];
    render(<ExpertsApp />);
    expect(await (await main()).findByText('12.50 credits')).toBeTruthy();
    await waitFor(() => expect(requests.filter((key) => key === 'GET credit-packages').length).toBeGreaterThan(1));
    expect((await main()).queryByRole('heading', { name: /^Buy credits/ })).toBeNull();
    expect((await main()).queryByRole('button', { name: /^Buy/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Buy credits' })).toBeNull();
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

describe('the return from a checkout', () => {
  const READ = 'GET credits/checkouts/cs_test_1';
  const pending = ok({ checkout: { status: 'pending', credits: null } });
  const paid = ok({ checkout: { status: 'paid', credits: '100.00' } });
  const reads = () => requests.filter((request) => request === READ).length;
  // One second at a time: a timer set by a render only runs in the next `act`.
  const wait = async (ms: number) => {
    for (let left = ms; left > 0; left -= 1000) {
      await act(() => vi.advanceTimersByTimeAsync(Math.min(left, 1000)));
    }
  };

  beforeEach(() => {
    window.history.replaceState(null, '', '/credits?checkout=cs_test_1');
    vi.useFakeTimers();
  });
  afterEach(() => void vi.useRealTimers());

  it('says the payment was received once the credits land, with the new balance everywhere', async () => {
    routes['GET credits'] = [balance('12.50'), balance('12.50'), balance('112.50')];
    routes[READ] = [pending, paid];
    render(<ExpertsApp />);
    await wait(100);
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toContain('Confirming your payment');
    expect(screen.getAllByText('12.50 credits')).toHaveLength(2);

    await wait(4000);
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toBe(
      'Payment received. 100.00 credits were added to the balance.',
    );
    expect(screen.getAllByText('112.50 credits')).toHaveLength(2);
    // A reload does not say it again, and nothing is read any more.
    expect(window.location.search).toBe('');
    await wait(60_000);
    expect(reads()).toBe(2);
  });

  it('says a payment that settles later is pending, then received when it lands', async () => {
    routes[READ] = [...Array.from({ length: 30 }, () => pending), paid];
    render(<ExpertsApp locale="pt-BR" />);
    await wait(20_000);
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toContain(
      'Os seus créditos chegam assim que o pagamento for confirmado.',
    );
    expect(window.location.search).toBe('?checkout=cs_test_1');
    await wait(5 * 60_000);
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toContain('Pagamento recebido.');
    expect(reads()).toBe(31);
  });

  it('stops after a bound, says the credits are on their way, and checks again when asked', async () => {
    routes[READ] = [pending];
    render(<ExpertsApp />);
    await wait(20 * 60_000);
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toContain('Your credits are on their way.');
    const bound = reads();
    await wait(20 * 60_000);
    expect(reads()).toBe(bound);

    routes[READ] = [paid];
    act(() => screen.getByRole('button', { name: 'Check again' }).click());
    await wait(100);
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toContain('Payment received.');
  });

  it('keeps asking when a read fails, and never takes the address for a payment', async () => {
    routes[READ] = [refused(502, 'UPSTREAM_UNAVAILABLE'), paid];
    const { unmount } = render(<ExpertsApp />);
    await wait(100);
    expect(within(screen.getByRole('main')).getByRole('status').textContent).not.toContain('Payment received');
    await wait(4000);
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toContain('Payment received.');
    unmount();

    window.history.replaceState(null, '', '/credits?checkout=paid');
    render(<ExpertsApp />);
    await wait(100);
    expect(within(screen.getByRole('main')).queryByRole('status')).toBeNull();
  });

  it('shows the page as it is after a cancelled checkout', async () => {
    window.history.replaceState(null, '', '/credits');
    render(<ExpertsApp />);
    await wait(100);
    expect(screen.getByText('Starter')).toBeTruthy();
    expect(within(screen.getByRole('main')).queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('leaves the checkout behind on another page', async () => {
    routes[READ] = [pending];
    render(<ExpertsApp />);
    await wait(100);
    act(() => screen.getByRole('button', { name: 'Your data' }).click());
    expect(`${window.location.pathname}${window.location.search}`).toBe('/data');
  });
});

describe('the history', () => {
  const HISTORY = 'GET credits/transfers';
  const row = (id: string, kind: string, amount: string, at: Date, package_name: string | null = null) => ({
    id,
    kind,
    amount,
    package_name,
    created_at: at.toISOString(),
  });
  // In the runner's own time zone, as the page groups in the person's.
  const day = (date: number, hour = 12) => new Date(2026, 11, date, hour);
  const history = (transfers: unknown[], next_cursor: string | null = null) =>
    ok({ transfers, next_cursor });
  const shown = async () => {
    const section = (await screen.findByRole('heading', { name: /^(History|Histórico)$/ })).closest('section')!;
    await within(section).findAllByRole('listitem');
    return within(section)
      .getAllByRole('listitem')
      .map((item) => [...item.querySelectorAll('span')].map((part) => part.textContent).join(' | '));
  };
  const everything = [
    row('t1', 'usage', '-1.20', day(27, 20)),
    row('t2', 'purchase', '100.00', day(27, 15), 'Starter'),
    row('t3', 'usage', '-0.10', day(27, 9)),
    row('t4', 'usage', '-3.00', day(26)),
    row('t5', 'refund', '-50.00', day(25), 'Starter'),
    row('t6', 'purchase', '1500.00', day(24)),
    row('t7', 'other', '5.00', day(23)),
    row('t8', 'welcome', '150.00', day(22)),
  ];

  it('dates and signs each kind, with the usage summed per day', async () => {
    routes[HISTORY] = [history(everything)];
    const { unmount } = render(<ExpertsApp />);
    expect(await shown()).toEqual([
      'Usage | Dec 27, 2026 | -1.30',
      'Purchase: Starter | Dec 27, 2026 | +100.00',
      'Usage | Dec 26, 2026 | -3.00',
      'Refund: Starter | Dec 25, 2026 | -50.00',
      'Purchase | Dec 24, 2026 | +1,500.00',
      'Adjustment | Dec 23, 2026 | +5.00',
      'Welcome credits | Dec 22, 2026 | +150.00',
    ]);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    unmount();

    render(<ExpertsApp locale="pt-BR" />);
    expect((await shown()).slice(0, 2)).toEqual([
      'Uso | 27 de dez. de 2026 | -1,30',
      'Compra: Starter | 27 de dez. de 2026 | +100,00',
    ]);
  });

  it('joins a day across pages, and says while its sum is not whole', async () => {
    const user = userEvent.setup();
    routes[HISTORY] = [
      history([row('t0', 'welcome', '1.00', day(27)), row('t1', 'usage', '-1.20', day(27))], 'two'),
    ];
    routes['GET credits/transfers?cursor=two'] = [
      history([row('t2', 'usage', '-0.90', day(27, 9)), row('t3', 'usage', '-2.00', day(26))]),
    ];
    render(<ExpertsApp />);
    expect(await shown()).toEqual([
      'Welcome credits | Dec 27, 2026 | +1.00',
      'Usage (partial) | Dec 27, 2026 | -1.20',
    ]);
    await user.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull());
    expect(await shown()).toEqual([
      'Welcome credits | Dec 27, 2026 | +1.00',
      'Usage | Dec 27, 2026 | -2.10',
      'Usage | Dec 26, 2026 | -2.00',
    ]);
  });

  it('reads on by itself while a page is only one day’s usage', async () => {
    routes[HISTORY] = [history([row('t1', 'usage', '-1.00', day(27))], 'two')];
    routes['GET credits/transfers?cursor=two'] = [history([row('t2', 'welcome', '9.00', day(26))])];
    render(<ExpertsApp />);
    expect(await shown()).toEqual(['Usage | Dec 27, 2026 | -1.00', 'Welcome credits | Dec 26, 2026 | +9.00']);
  });

  it('says that there is none yet, or that it could not be read, and takes the app’s own', async () => {
    routes[HISTORY] = [history([])];
    const first = render(<ExpertsApp />);
    expect(await screen.findByText('Nothing here yet.')).toBeTruthy();
    first.unmount();
    routes[HISTORY] = [refused(502, 'UPSTREAM_UNAVAILABLE')];
    const second = render(<ExpertsApp />);
    expect(await screen.findByText('Your history could not be loaded. Try again later.')).toBeTruthy();
    second.unmount();
    render(<ExpertsApp components={{ CreditHistory: () => <p>My statement</p> }} />);
    expect(await screen.findByText('My statement')).toBeTruthy();
  });

  it('serves a screen of the app’s own', async () => {
    routes[HISTORY] = [history(everything)];
    const Own = () => {
      const { status, rows, hasMore } = useCreditHistory();
      return <p>{`${status} ${rows.length} ${hasMore}`}</p>;
    };
    render(
      <ExpertsProvider>
        <Own />
      </ExpertsProvider>,
    );
    expect(await screen.findByText('ready 7 false')).toBeTruthy();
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
