/** Whether people sign in to this site. Without accounts it is one person's own copy, with one practice account. */
export const siteHasAccounts = () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL);
