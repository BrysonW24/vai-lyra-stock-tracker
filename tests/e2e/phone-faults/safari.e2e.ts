import { phoneFaults } from './checks';

// Named safari.e2e.ts so playwright.config.ts runs it in Safari's engine and not in the phone project.
phoneFaults();
