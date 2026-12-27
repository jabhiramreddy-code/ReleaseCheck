import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeReleaseStatusFromMask,
  countCompletedSteps,
  maskToReleaseSteps,
  maskToStepIds,
  TOTAL_STEPS,
  type ReleaseRecord,
} from '@releasecheck/shared';
import App from './App';
import { releaseApi } from './api/releaseApi';

vi.mock('./api/releaseApi', () => ({
  releaseApi: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    toggleStep: vi.fn(),
    remove: vi.fn(),
  },
}));

function makeRelease(overrides: Partial<ReleaseRecord> = {}): ReleaseRecord {
  const mask = overrides.completedMask ?? 0;
  return {
    id: overrides.id ?? 'rel-1',
    name: overrides.name ?? 'Version 1.0.1',
    date: overrides.date ?? '2026-09-20T14:30:00.000Z',
    status: overrides.status ?? computeReleaseStatusFromMask(mask),
    additionalInfo: overrides.additionalInfo ?? 'Initial notes',
    completedMask: mask,
    completedStepIds: maskToStepIds(mask),
    completedCount: countCompletedSteps(mask),
    totalSteps: TOTAL_STEPS,
    steps: maskToReleaseSteps(mask),
    createdAt: '2026-09-20T00:00:00.000Z',
    updatedAt: '2026-09-20T00:00:00.000Z',
  };
}

describe('ReleaseCheck SPA', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders releases list and navigates into editor to toggle a step', async () => {
    const user = userEvent.setup();
    const initial = makeRelease({ id: 'rel-1', name: 'Version 1.0.1', completedMask: 0 });
    const toggled = makeRelease({ id: 'rel-1', name: 'Version 1.0.1', completedMask: 1 });

    vi.mocked(releaseApi.list).mockResolvedValue([initial]);
    vi.mocked(releaseApi.toggleStep).mockResolvedValue(toggled);

    render(<App />);

    expect(await screen.findByText('Version 1.0.1')).toBeInTheDocument();
    expect(screen.getByText('Planned')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View Version 1.0.1' }));
    const checkbox = await screen.findByLabelText(
      'All relevant GitHub pull requests have been merged'
    );
    await user.click(checkbox);

    await waitFor(() => {
      expect(releaseApi.toggleStep).toHaveBeenCalledWith('rel-1', 0, true);
    });
    expect(await screen.findByText('Ongoing')).toBeInTheDocument();
  });

  it('opens New release form and creates a release', async () => {
    const user = userEvent.setup();
    const created = makeRelease({ id: 'rel-2', name: 'Version 2.0.0', completedMask: 1 });

    vi.mocked(releaseApi.list).mockResolvedValue([]);
    vi.mocked(releaseApi.create).mockResolvedValue(created);

    render(<App />);
    await screen.findByText('No releases yet');

    await user.click(screen.getByRole('button', { name: /New release/i }));
    await user.type(screen.getByLabelText('Release'), 'Version 2.0.0');
    await user.click(screen.getByLabelText('All relevant GitHub pull requests have been merged'));
    await user.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(releaseApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Version 2.0.0',
          completedStepIds: [0],
        })
      );
    });
    expect(await screen.findByText('Ongoing')).toBeInTheDocument();
  });

  it('deletes a release via confirmation modal', async () => {
    const user = userEvent.setup();
    vi.mocked(releaseApi.list).mockResolvedValue([makeRelease({ id: 'rel-1', name: 'Version 1.0.1' })]);
    vi.mocked(releaseApi.remove).mockResolvedValue(true);

    render(<App />);
    await screen.findByText('Version 1.0.1');

    await user.click(screen.getByRole('button', { name: 'Delete Version 1.0.1' }));
    await user.click(screen.getByRole('button', { name: /^Delete$/i }));

    await waitFor(() => {
      expect(releaseApi.remove).toHaveBeenCalledWith('rel-1');
    });
    expect(await screen.findByText('No releases yet')).toBeInTheDocument();
  });
});
