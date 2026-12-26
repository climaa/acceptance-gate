import { optOutBeforeSend } from '@gate/logger/analytics';
import { Analytics } from '@vercel/analytics/next';
import { describe, expect, it } from 'vitest';

import { SiteAnalytics } from './analytics';

describe('SiteAnalytics', () => {
  it("mounts the beacon with the owner's opt-out attached", () => {
    // Arrange & Act
    const element = SiteAnalytics();

    // Assert
    expect(element.type).toBe(Analytics);
    expect(element.props).toEqual({ beforeSend: optOutBeforeSend });
  });
});
