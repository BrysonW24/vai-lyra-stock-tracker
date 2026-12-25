/**
 * Where the "what Lyra knows" page accounts for each per-person table. The list of tables itself is
 * PERSON_TABLES (lib/person-data), the one the export and the delete use: the route reads whatever is
 * on it, and the test beside this file fails until a new table is given a home here.
 */

/** Tables the page's own sections and the memory panel already speak for. */
export const SHOWN_IN_SECTIONS: readonly string[] = [
  'profiles', 'operator_profiles', 'portfolio_positions', 'watchlist_items', 'user_trade_logs', 'holding_plans', 'trade_reasons',
  'user_alert_preferences', 'notification_channels', 'preference_profiles', 'user_settings', 'interaction_events', 'chat_turns',
  'person_facts',
  // Counted the way the download finds them, which includes sign-ups made while signed out.
  'briefing_subscribers',
];

export interface KeptGroup {
  label: string;
  tables: readonly string[];
  /** The page that shows them. Without one they are only in the download. */
  page?: { href: string; label: string };
}

export const KEPT_GROUPS: readonly KeptGroup[] = [
  { label: 'Alert mutes and choices for single names', tables: ['alert_mutes', 'ticker_alert_preferences'] },
  { label: 'Findings made for you', tables: ['findings'], page: { href: '/findings', label: 'Findings' } },
  { label: 'Changes you confirmed in Ask', tables: ['confirmed_changes'], page: { href: '/account/changes', label: 'Changes Lyra made' } },
  { label: 'Records of shares you sold, with any you removed', tables: ['sold_lots'], page: { href: '/portfolio/sold', label: 'Shares you sold' } },
  // No page shows the plan yet (the date, the starting amount, the monthly amount); its figure is the Money goal above.
  { label: 'Your goal as a plan', tables: ['account_goals'] },
  { label: 'What you said about your monthly amount', tables: ['account_deposits'] },
  { label: 'How far a fall you would sit through', tables: ['account_fall_limits'] },
  {
    label: 'Paper trading records',
    tables: ['paper_accounts', 'paper_equity_snapshots', 'paper_positions', 'paper_trades', 'paper_trade_ideas'],
    page: { href: '/paper-bot', label: 'Paper Bot' },
  },
  {
    label: 'Paper orders, trading settings, checks and notes',
    tables: [
      'paper_bot_research_candidates', 'paper_orders', 'paper_trade_journal', 'trading_settings', 'order_intents', 'order_approvals',
      'execution_audit_logs',
    ],
  },
  { label: 'Alerts and messages made for you', tables: ['stock_alerts', 'notification_events', 'notification_deliveries', 'notification_engagements', 'outbound_messages', 'send_queue', 'message_log', 'message_events'] },
  { label: 'Messages you sent Lyra and ratings you gave', tables: ['inbound_messages', 'content_feedback'] },
  { label: 'Browser alerts, chat links and linked identity', tables: ['push_subscriptions', 'channel_pairing_codes', 'telegram_chat_proofs', 'people'] },
  { label: 'Readings worked out for your names', tables: ['portfolio_signal_overlay', 'watchlist_signal_overlay', 'trade_day_snapshots', 'call_records'] },
  { label: 'Notes, strategies and research', tables: ['user_research_notes', 'user_strategies', 'simulation_runs', 'research_tasks', 'trade_journal_entries'] },
  { label: 'Which feedback on GitHub is yours', tables: ['feedback_issues'], page: { href: '/feedback', label: 'Your feedback' } },
  { label: 'Ideas you posted and votes', tables: ['community_ideas', 'community_idea_votes'] },
  { label: 'Setup and learning progress', tables: ['onboarding_progress', 'activation_events', 'user_education_progress'] },
  { label: 'Records of AI and app use', tables: ['ai_runs', 'api_usage_logs'] },
];
