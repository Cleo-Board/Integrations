'use strict';

// What Cleo Board answers with a repository deployment, shaped as the contract's RepositoryDeployment schema, for Zapier
// to show before a Zap runs. ticketKeys is empty until Cleo Board has worked through it, a few seconds later.

module.exports = {
  id: '0199a000-0000-7000-8000-000000000022',
  teamId: '0199a000-0000-7000-8000-000000000004',
  repository: 'acme/checkout',
  commit: '4f2a9c1d7e6b8a3f5c0d9e8b7a6f5e4d3c2b1a09',
  environment: 'production',
  status: 'Success',
  livePercentage: 100,
  title: 'Checkout 1.42.0',
  url: 'https://deploy.example.com/checkout/1.42.0',
  deployedAt: '2026-12-15T08:00:00Z',
  receivedAt: '2026-12-15T08:00:04Z',
  problem: null,
  ticketKeys: [],
};
