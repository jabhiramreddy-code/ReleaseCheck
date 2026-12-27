export const typeDefs = /* GraphQL */ `
  enum ReleaseStatus {
    planned
    ongoing
    done
  }

  type StepDefinition {
    id: Int!
    key: String!
    label: String!
  }

  type ReleaseStep {
    id: Int!
    key: String!
    label: String!
    completed: Boolean!
  }

  type Release {
    id: ID!
    name: String!
    date: String!
    status: ReleaseStatus!
    additionalInfo: String
    completedStepIds: [Int!]!
    completedMask: Int!
    completedCount: Int!
    totalSteps: Int!
    steps: [ReleaseStep!]!
    createdAt: String!
    updatedAt: String!
  }

  input CreateReleaseInput {
    name: String!
    date: String!
    additionalInfo: String
    completedStepIds: [Int!]
  }

  input UpdateReleaseInput {
    name: String
    date: String
    additionalInfo: String
    completedStepIds: [Int!]
  }

  input ToggleReleaseStepInput {
    releaseId: ID!
    stepId: Int!
    completed: Boolean!
  }

  type Query {
    releases: [Release!]!
    release(id: ID!): Release
    stepDefinitions: [StepDefinition!]!
  }

  type Mutation {
    createRelease(input: CreateReleaseInput!): Release!
    updateRelease(id: ID!, input: UpdateReleaseInput!): Release
    toggleReleaseStep(input: ToggleReleaseStepInput!): Release
    deleteRelease(id: ID!): Boolean!
  }
`;
