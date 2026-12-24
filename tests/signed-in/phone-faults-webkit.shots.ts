import { test } from '../e2e/support';
import { accountPhoneFaults } from './phone-faults';

// Safari's engine, for this file alone.
test.use({ browserName: 'webkit' });

accountPhoneFaults();
