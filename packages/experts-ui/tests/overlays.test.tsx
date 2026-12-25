// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionMenu, Modal, ToastProvider, useToast } from '../src/react/index.js';

let closedInPage: boolean | null;

beforeEach(() => {
  closedInPage = null;
  // jsdom has the element, not its methods.
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      if (!this.open) return;
      closedInPage = this.isConnected;
      this.open = false;
      queueMicrotask(() => this.dispatchEvent(new Event('close')));
    },
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('<Modal/>', () => {
  const setup = (onClose = vi.fn()) => {
    render(
      <StrictMode>
        <Modal open onClose={onClose} title="Rename" description="Shown in the list.">
          <input aria-label="Name" />
        </Modal>
      </StrictMode>,
    );
    return onClose;
  };

  it('opens as a modal dialog named by its title', async () => {
    const onClose = setup();
    const dialog = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Rename' });
    expect(dialog.open).toBe(true);
    await act(async () => {});
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks to close on Esc, on the button and on a click outside', async () => {
    const onClose = setup();
    const dialog = screen.getByRole('dialog');
    expect(fireEvent(dialog, new Event('cancel', { cancelable: true }))).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('asks the app when the browser closes it on its own', async () => {
    const onClose = setup();
    const dialog = screen.getByRole<HTMLDialogElement>('dialog');
    await act(async () => dialog.close());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(true);
  });

  it('stays open when a drag that started inside ends outside', () => {
    const onClose = setup();
    fireEvent.pointerDown(screen.getByLabelText('Name'));
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('starts over each time it opens', async () => {
    const App = () => {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <Modal open={open} onClose={() => setOpen(false)} title="Rename">
            <input aria-label="Name" />
          </Modal>
        </>
      );
    };
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('Name'), 'draft');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    // The browser gives the focus back only then.
    expect(closedInPage).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('');
  });
});

describe('useToast()', () => {
  const undo = vi.fn();
  const Buttons = () => {
    const toast = useToast();
    return (
      <>
        <button type="button" onClick={() => toast({ message: 'Saved' })}>
          Save
        </button>
        <button
          type="button"
          onClick={() => toast({ message: 'Archived', action: { label: 'Undo', onSelect: undo } })}
        >
          Archive
        </button>
      </>
    );
  };
  const setup = () => {
    vi.useFakeTimers();
    undo.mockReset();
    render(
      <ToastProvider>
        <Buttons />
      </ToastProvider>,
    );
  };
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  it('announces a message in a region that was already there, then removes it', () => {
    setup();
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    click('Save');
    expect(region.textContent).toContain('Saved');
    pass(5000);
    expect(region.textContent).toBe('');
  });

  it('gives an action more time, and runs it once', () => {
    setup();
    click('Archive');
    pass(9000);
    click('Undo');
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Archived')).toBeNull();
  });

  it('waits while the person is on it', () => {
    setup();
    click('Save');
    const toast = screen.getByText('Saved').parentElement!;
    fireEvent.pointerEnter(toast);
    pass(20000);
    expect(screen.getByText('Saved')).toBeTruthy();
    fireEvent.pointerLeave(toast);
    pass(5000);
    expect(screen.queryByText('Saved')).toBeNull();
  });

  it('keeps the last three', () => {
    setup();
    click('Archive');
    for (let index = 0; index < 3; index += 1) click('Save');
    expect(screen.queryByText('Archived')).toBeNull();
    expect(screen.getAllByText('Saved')).toHaveLength(3);
  });

  it('throws outside its provider', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Buttons />)).toThrow(/ToastProvider/);
    error.mockRestore();
  });
});

describe('<ActionMenu/>', () => {
  const rename = vi.fn();
  const remove = vi.fn();
  const setup = () => {
    rename.mockReset();
    remove.mockReset();
    render(
      <ActionMenu
        label="Actions for Run 42"
        items={[
          { id: 'rename', label: 'Rename', onSelect: rename },
          { id: 'copy', label: 'Copy', onSelect: vi.fn(), disabled: true },
          { id: 'delete', label: 'Delete', onSelect: remove, danger: true },
        ]}
      />,
    );
    return screen.getByRole('button', { name: 'Actions for Run 42' });
  };
  const item = (name: string) => screen.getByRole('menuitem', { name });

  it('moves between the enabled items with the keyboard', async () => {
    const user = userEvent.setup();
    const trigger = setup();
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(item('Rename'));
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(item('Delete'));
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(item('Rename'));
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(item('Delete'));
  });

  it('closes on Esc without reaching what is around it, and gives focus back', async () => {
    const user = userEvent.setup();
    const trigger = setup();
    await user.click(trigger);
    expect(fireEvent.keyDown(item('Rename'), { key: 'Escape' })).toBe(false);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes before it runs an action, with focus back on the button', async () => {
    const user = userEvent.setup();
    const trigger = setup();
    remove.mockImplementation(() => {
      expect(document.activeElement).toBe(trigger);
    });
    await user.click(trigger);
    await user.click(item('Delete'));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes on a click outside and on scrolling', async () => {
    const user = userEvent.setup();
    const trigger = setup();
    await user.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(trigger);
    fireEvent.scroll(window);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('draws nothing without items', () => {
    const { container } = render(<ActionMenu label="Actions" items={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
