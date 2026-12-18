'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  SERVICE_CONNECT_ERRORS,
  type ServiceConnectError,
  type ServiceView,
} from '../shared/services.js';
import { callExperts, type ExpertsError } from './api.js';
import { useExperts } from './ExpertsProvider.js';
import type { ReadStatus } from './data.js';

export type UseConnectedServices = {
  status: ReadStatus;
  /** The services the person can connect; empty when the app offers none. */
  services: ServiceView[];
  error: ExpertsError | null;
  /** Sends the browser to the service to connect; `false` when it could not start. */
  connect: (serviceId: string) => Promise<boolean>;
  /** The service a connection is starting with. */
  connecting: string | null;
  /** Disconnects the person from the service and reads the list again. */
  disconnect: (serviceId: string) => Promise<boolean>;
  /** The service being disconnected. */
  disconnecting: string | null;
  /** Which of `connect` and `disconnect` failed last, and why. */
  actionError: ServiceActionError | null;
};

export type ServiceActionError = { action: 'connect' | 'disconnect'; error: ExpertsError };

type Read = {
  actorId: string;
  status: ReadStatus;
  services: ServiceView[];
  error: ExpertsError | null;
};

const CONNECTED = 'service_connected';
const ERROR = 'service_error';

// Where the service returns the browser: this page, without a previous outcome.
const currentPage = () => {
  const url = new URL(window.location.href);
  url.searchParams.delete(CONNECTED);
  url.searchParams.delete(ERROR);
  return `${url.pathname}${url.search}${url.hash}`;
};

/** The services the signed-in person connected their account at, and connecting more. */
export const useConnectedServices = (): UseConnectedServices => {
  const { basePath, auth } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const [read, setRead] = useState<Read | null>(null);
  const [version, setVersion] = useState(0);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ServiceActionError | null>(null);

  useEffect(() => {
    if (!actorId) return;
    let live = true;
    void callExperts<{ services: ServiceView[] }>({
      basePath,
      path: 'services',
      method: 'GET',
    }).then((result) => {
      if (!live) return;
      // The handler serves no `services` route when the app offers no service.
      if (!result.ok && result.error.status === 404) {
        setRead({ actorId, status: 'ready', services: [], error: null });
        return;
      }
      setRead(
        result.ok
          ? { actorId, status: 'ready', services: result.data.services, error: null }
          : { actorId, status: 'unavailable', services: [], error: result.error },
      );
    });
    return () => {
      live = false;
    };
  }, [actorId, basePath, version]);

  const connect = useCallback(
    async (serviceId: string) => {
      setConnecting(serviceId);
      setActionError(null);
      const result = await callExperts<{ authorize_url: string }>({
        basePath,
        path: `services/${encodeURIComponent(serviceId)}/connect`,
        method: 'POST',
        body: { next: currentPage() },
      });
      if (!result.ok) {
        setConnecting(null);
        setActionError({ action: 'connect', error: result.error });
        return false;
      }
      window.location.assign(result.data.authorize_url);
      return true;
    },
    [basePath],
  );

  const disconnect = useCallback(
    async (serviceId: string) => {
      setDisconnecting(serviceId);
      setActionError(null);
      const result = await callExperts<void>({
        basePath,
        path: `services/${encodeURIComponent(serviceId)}/disconnect`,
        method: 'POST',
      });
      setDisconnecting(null);
      if (!result.ok) {
        setActionError({ action: 'disconnect', error: result.error });
        return false;
      }
      setVersion((current) => current + 1);
      return true;
    },
    [basePath],
  );

  const current = read && read.actorId === actorId ? read : null;
  return {
    status: current?.status ?? 'loading',
    services: current?.services ?? [],
    error: current?.error ?? null,
    connect,
    connecting,
    disconnect,
    disconnecting,
    actionError,
  };
};

/** How the last connection ended, as the service's return left it in the URL. */
export type ServiceConnectResult = { connected: string } | { error: ServiceConnectError } | null;

const readResult = (): ServiceConnectResult => {
  if (typeof window === 'undefined') return null;
  const params = new URL(window.location.href).searchParams;
  const connected = params.get(CONNECTED);
  if (connected) return { connected };
  const error = params.get(ERROR);
  if (!error) return null;
  const known = (SERVICE_CONNECT_ERRORS as readonly string[]).includes(error);
  return { error: known ? (error as ServiceConnectError) : 'SERVICE_CONNECT_UNAVAILABLE' };
};

/**
 * Reads the outcome of a connection from `?service_connected=` or
 * `?service_error=` once, and takes it off the URL so a reload does not show
 * it again.
 */
export const useServiceConnectResult = (): ServiceConnectResult => {
  const [result] = useState(readResult);
  useEffect(() => {
    if (!result) return;
    const page = currentPage();
    if (page !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, '', page);
    }
  }, [result]);
  return result;
};
