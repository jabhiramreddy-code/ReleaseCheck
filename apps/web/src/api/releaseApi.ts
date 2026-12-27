import type {
  CreateReleaseInput,
  ReleaseRecord,
  UpdateReleaseInput,
} from '@releasecheck/shared';
import { graphqlRequest } from './graphqlClient';

const RELEASE_FIELDS = `
  id
  name
  date
  status
  additionalInfo
  completedStepIds
  completedMask
  completedCount
  totalSteps
  steps {
    id
    key
    label
    completed
  }
  createdAt
  updatedAt
`;

const LIST_RELEASES_QUERY = `
  query ListReleases {
    releases {
      ${RELEASE_FIELDS}
    }
  }
`;

const GET_RELEASE_QUERY = `
  query GetRelease($id: ID!) {
    release(id: $id) {
      ${RELEASE_FIELDS}
    }
  }
`;

const CREATE_RELEASE_MUTATION = `
  mutation CreateRelease($input: CreateReleaseInput!) {
    createRelease(input: $input) {
      ${RELEASE_FIELDS}
    }
  }
`;

const UPDATE_RELEASE_MUTATION = `
  mutation UpdateRelease($id: ID!, $input: UpdateReleaseInput!) {
    updateRelease(id: $id, input: $input) {
      ${RELEASE_FIELDS}
    }
  }
`;

const TOGGLE_STEP_MUTATION = `
  mutation ToggleReleaseStep($input: ToggleReleaseStepInput!) {
    toggleReleaseStep(input: $input) {
      ${RELEASE_FIELDS}
    }
  }
`;

const DELETE_RELEASE_MUTATION = `
  mutation DeleteRelease($id: ID!) {
    deleteRelease(id: $id)
  }
`;

export const releaseApi = {
  async list(signal?: AbortSignal): Promise<ReleaseRecord[]> {
    const data = await graphqlRequest<{ releases: ReleaseRecord[] }>(
      LIST_RELEASES_QUERY,
      undefined,
      { signal }
    );
    return data.releases;
  },

  async getById(id: string, signal?: AbortSignal): Promise<ReleaseRecord | null> {
    const data = await graphqlRequest<{ release: ReleaseRecord | null }>(
      GET_RELEASE_QUERY,
      { id },
      { signal }
    );
    return data.release;
  },

  async create(input: CreateReleaseInput): Promise<ReleaseRecord> {
    const data = await graphqlRequest<{ createRelease: ReleaseRecord }>(
      CREATE_RELEASE_MUTATION,
      { input }
    );
    return data.createRelease;
  },

  async update(id: string, input: UpdateReleaseInput): Promise<ReleaseRecord> {
    const data = await graphqlRequest<{ updateRelease: ReleaseRecord }>(
      UPDATE_RELEASE_MUTATION,
      { id, input }
    );
    return data.updateRelease;
  },

  async toggleStep(
    releaseId: string,
    stepId: number,
    completed: boolean
  ): Promise<ReleaseRecord> {
    const data = await graphqlRequest<{ toggleReleaseStep: ReleaseRecord }>(
      TOGGLE_STEP_MUTATION,
      { input: { releaseId, stepId, completed } }
    );
    return data.toggleReleaseStep;
  },

  async remove(id: string): Promise<boolean> {
    const data = await graphqlRequest<{ deleteRelease: boolean }>(
      DELETE_RELEASE_MUTATION,
      { id }
    );
    return data.deleteRelease;
  },
};
