import 'posthog-js/dist/web-vitals.js';
import 'posthog-js/dist/exception-autocapture.js';
import { AnalyticsExtensions, ErrorTrackingExtensions } from 'posthog-js/dist/extension-bundles.js';
import { posthog } from 'posthog-js/dist/module.slim.no-external.js';
import type { Details } from './analytics.ts';
import { removeAddressDetails } from './private-addresses.ts';
import { isStandalone } from './pwa.tsx';

interface Visitor {
  key: string;
  who: string;
  role: string;
}

export function startPosthog({ key, who, role }: Visitor, isWanted: () => boolean) {
  posthog.init(key, {
    api_host: `${location.origin}/api/analytics`,
    extensionClasses: { ...AnalyticsExtensions, ...ErrorTrackingExtensions },
    bootstrap: { distinctID: who, isIdentifiedID: true },
    persistence: 'memory',
    autocapture: false,
    rageclick: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    capture_performance: {
      web_vitals: true,
      web_vitals_attribution: false,
      network_timing: false,
    },
    capture_exceptions: true,
    disable_session_recording: true,
    disable_surveys: true,
    disable_external_dependency_loading: true,
    advanced_disable_flags: true,
    disable_capture_url_hashes: true,
    save_campaign_params: false,
    save_referrer: false,
    property_denylist: ['title'],
    before_send: event => (event && isWanted() ? removeAddressDetails(event) : null),
  });

  posthog.register({
    role,
    app: 'komoda',
    opened_as: isStandalone() ? 'app' : 'page',
    $geoip_disable: true,
  });
}

export const captureScreen = (screen: string) =>
  posthog.capture('$pageview', { screen, $current_url: `${location.origin}/${screen}` });

export const captureEvent = (event: string, details: Details) => posthog.capture(event, details);

export const captureProblem = (error: Error) => posthog.captureException(error);
