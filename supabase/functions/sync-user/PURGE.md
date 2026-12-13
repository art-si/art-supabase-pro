# Permanently deleting an unlinked disabled account

This is separate from the existing status change and from soft deactivation. Existing Web clients using action "delete" still soft-deactivate; never retry a failed permanent delete through that alias.

1. A reviewed database administrator applies purge-disabled.sql using the repository's direct-SQL delivery workflow. Verify the service-role-only public wrapper and the non-exposed transaction function before deploying the Edge change.
2. Deploy sync-user, then release both clients. Until then, inspection and permanent deletion fail closed. Do not advertise the operation as live without checking the deployment.
3. Use action inspect_disabled with id and auth_user_id. It checks eligibility without changing the account. Action purge_disabled repeats every check in the transaction before deleting both rows and saving a minimal audit record.
4. Only platform superusers with System:User:Delete can use it. No bulk operation. The account must be ordinary, already disabled and banned, have no roles or linked employee, and have no storage ownership or declared business foreign-key references. Previous sign-ins do not block deletion. Auth deletion removes sessions and session-bound refresh tokens; legacy refresh tokens are removed in the same transaction. Previously issued access JWTs can remain valid until expiry. Existing independent audit and business records remain intact. If any check refuses the deletion, keep the account disabled rather than forcing it. Existing soft-deactivated accounts are not automatically selected or cleaned up.

Run the integration fixture in an isolated in-process database, not against a live project:

    PLATFORM_PGLITE_MODULE=/path/to/pglite node tests/integration/user-physical-delete-fixture.mjs
    node --test supabase/functions/sync-user/audit.test.mjs

The PGlite fixture creates two test accounts to delete, protected/used/linked examples to retain, a non-mutating inspection, and a forced second-delete failure to verify rollback.