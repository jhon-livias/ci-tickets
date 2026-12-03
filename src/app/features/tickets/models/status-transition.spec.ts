import { nextStatuses } from './status-transition';

describe('status transitions', () => {
  it('keeps a derived ticket in the operable queue', () => {
    expect(nextStatuses('DERIVED')).toEqual(['IN_REVIEW', 'RESOLVED', 'RETURNED']);
    expect(nextStatuses('RESOLVED')).toEqual([]);
  });
});
