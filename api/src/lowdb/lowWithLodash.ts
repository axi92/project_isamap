import { Low } from 'lowdb';
import lodash from 'lodash';

export class LowWithLodash<T> extends Low<T> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  chain: any;

  async initializeChain() {
    if (this.data) {
      this.chain = lodash.chain(this.data);
    }
  }
}
