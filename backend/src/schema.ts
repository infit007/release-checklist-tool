export const schema = `
  enum ReleaseStatus {
    planned
    ongoing
    done
  }

  type Step {
    id: Int!
    title: String!
    completed: Boolean!
  }

  type Release {
    id: ID!
    name: String!
    date: String!
    status: ReleaseStatus!
    additionalInfo: String!
    steps: [Step!]!
    completedCount: Int!
    totalSteps: Int!
    createdAt: String!
    updatedAt: String!
  }

  input CreateReleaseInput {
    name: String!
    date: String!
    additionalInfo: String
  }

  input ToggleStepInput {
    releaseId: ID!
    stepId: Int!
  }

  input UpdateReleaseInfoInput {
    releaseId: ID!
    additionalInfo: String!
  }

  type Query {
    releases: [Release!]!
    release(id: ID!): Release
  }

  type Mutation {
    createRelease(input: CreateReleaseInput!): Release!
    toggleStep(input: ToggleStepInput!): Release!
    updateReleaseInfo(input: UpdateReleaseInfoInput!): Release!
    deleteRelease(id: ID!): Boolean!
  }
`;
