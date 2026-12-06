import { render, waitFor } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';

vi.mock('../../lib/serviceUrl', () => ({
  SERVICE_BASE_URL: 'https://disability-after-school.web.app',
}));

import SEOHead from '../../components/common/SEOHead';

test('uses the after-school Open Graph image and large-card metadata', async () => {
  render(
    <HelmetProvider>
      <SEOHead title="장애 청소년 방과후 교실" description="방과후 활동 기록" path="/" isHome />
    </HelmetProvider>,
  );

  await waitFor(() => {
    expect(document.querySelector('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://disability-after-school.web.app/og-image.png',
    );
  });
  expect(document.querySelector('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
  expect(document.querySelector('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
  expect(document.querySelector('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  expect(document.querySelector('meta[name="twitter:image"]')).toHaveAttribute(
    'content',
    'https://disability-after-school.web.app/og-image.png',
  );
});

test('uses the fully spaced service name in page titles and Open Graph metadata', async () => {
  render(
    <HelmetProvider>
      <SEOHead title="이용약관" description="서비스 이용약관" path="/terms" />
    </HelmetProvider>,
  );

  await waitFor(() => {
    expect(document.title).toBe('이용약관 - 장애 청소년 방과후 교실 기록관리 시스템');
  });
  expect(document.querySelector('meta[property="og:site_name"]')).toHaveAttribute(
    'content',
    '장애 청소년 방과후 교실 기록관리 시스템',
  );
});
