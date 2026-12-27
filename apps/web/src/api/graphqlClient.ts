export interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string; extensions?: { code?: string } }>;
}

export class GraphQLClientError extends Error {
  public readonly status?: number;
  public readonly code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'GraphQLClientError';
    this.status = status;
    this.code = code;
  }
}

const DEFAULT_GRAPHQL_URL = '/graphql';

export function getGraphQLEndpoint(): string {
  const configured = import.meta.env.VITE_GRAPHQL_URL;
  return configured && configured.trim().length > 0 ? configured.trim() : DEFAULT_GRAPHQL_URL;
}

export async function graphqlRequest<TData, TVariables = Record<string, unknown>>(
  query: string,
  variables?: TVariables,
  options?: { signal?: AbortSignal; endpoint?: string }
): Promise<TData> {
  const endpoint = options?.endpoint ?? getGraphQLEndpoint();

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query, variables }),
    signal: options?.signal,
  });

  let payload: GraphQLResponse<TData>;
  try {
    payload = (await response.json()) as GraphQLResponse<TData>;
  } catch {
    throw new GraphQLClientError(
      `Server returned HTTP ${response.status} with non-JSON response.`,
      response.status
    );
  }

  if (payload.errors && payload.errors.length > 0) {
    const first = payload.errors[0];
    throw new GraphQLClientError(
      first.message || 'GraphQL request failed.',
      response.status,
      first.extensions?.code
    );
  }

  if (!response.ok || !payload.data) {
    throw new GraphQLClientError(
      `Request failed with HTTP ${response.status}.`,
      response.status
    );
  }

  return payload.data;
}
