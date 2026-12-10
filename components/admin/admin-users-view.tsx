"use client";

import * as React from "react";
import { Search, Users } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { UserRole } from "@/lib/types";
import { getInitials } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

export interface AdminUserRow {
  id: string;
  full_name: string;
  role: UserRole;
  education_level: string | null;
  language_pref: string;
  onboarded: boolean;
  created_at: string;
  balance: number;
  held: number;
  attempts_count: number;
}

export function AdminUsersView({
  initialUsers,
  currentAdminId,
}: {
  initialUsers: AdminUserRow[];
  currentAdminId: string;
}) {
  const [users, setUsers] = React.useState(initialUsers);
  const [query, setQuery] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<string>("all");
  const [updatingId, setUpdatingId] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        (u.education_level?.toLowerCase().includes(q) ?? false) ||
        u.language_pref.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [users, query, roleFilter]);

  const handleRoleChange = async (userId: string, newRole: UserRole) => {
    if (userId === currentAdminId && newRole !== "admin") {
      toast.error("You cannot demote your own active admin session.");
      return;
    }
    const prev = users;
    setUsers((list) =>
      list.map((u) => (u.id === userId ? { ...u, role: newRole } : u))
    );
    setUpdatingId(userId);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_set_user_role", {
        p_target_user_id: userId,
        p_new_role: newRole,
      });
      if (error) throw error;
      toast.success(`Role updated to ${newRole}`);
    } catch (err) {
      setUsers(prev);
      toast.error(
        err instanceof Error ? err.message : "Could not update user role."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <PageMotion className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              Users ({filtered.length})
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Manage roles, inspect credit balances, and review assessment
              activity.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search users..."
                className="h-9 w-56 pl-9 text-xs"
              />
            </div>
            <select
              aria-label="Filter users by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-9 rounded-xl border border-input bg-background px-3 text-xs"
            >
              <option value="all">All roles</option>
              <option value="learner">Learner</option>
              <option value="contributor">Contributor</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </CardHeader>

        <CardContent>
          {filtered.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="No users found"
              description="Try clearing your search or role filter."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border/70 text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 pr-4">User</th>
                    <th className="py-3 px-4">Track &amp; Lang</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Wallet</th>
                    <th className="py-3 pl-4 text-right">Attempts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filtered.map((u) => (
                    <tr
                      key={u.id}
                      className="transition-colors hover:bg-secondary/30"
                    >
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl brand-gradient text-xs font-bold text-white">
                            {getInitials(u.full_name)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">
                              {u.full_name || "Unnamed User"}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Joined{" "}
                              {new Date(u.created_at).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted-foreground">
                        {u.education_level || "—"} · {u.language_pref}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          aria-label={`Change role for ${u.full_name}`}
                          value={u.role}
                          disabled={updatingId === u.id}
                          onChange={(e) =>
                            handleRoleChange(u.id, e.target.value as UserRole)
                          }
                          className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs font-medium disabled:opacity-50"
                        >
                          <option value="learner">Learner</option>
                          <option value="contributor">Contributor</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold tabular-nums">
                            {u.balance}
                          </span>
                          {u.held > 0 && (
                            <Badge tone="warning" className="text-[10px] px-1.5">
                              +{u.held} held
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 pl-4 text-right font-medium tabular-nums">
                        {u.attempts_count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </PageMotion>
  );
}
