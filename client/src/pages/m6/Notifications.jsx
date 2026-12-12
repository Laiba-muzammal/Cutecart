import { useState } from 'react';
import { Layout } from '@/components/Layout';
import { Button } from '@/components/ui/button';
import { RequireRole } from '@/components/shell/RequireRole';
import { EmptyState, QueryState } from '@/components/shell/StateViews';
import { useMarkAllRead, useMarkRead, useNotifications } from '@/lib/m6Api';

export default function Notifications() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const query = useNotifications({ unreadOnly, pageSize: 50 });
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();

  return (
    <Layout>
      <div className="container mx-auto max-w-3xl px-4 py-10">
        <RequireRole>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-bold">Messages</h1>
            <div className="flex gap-2">
              <Button
                variant="outline"
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly((v) => !v)}
              >
                {unreadOnly ? 'Show all' : 'Unread only'}
              </Button>
              <Button
                variant="outline"
                onClick={() => markAll.mutate()}
                disabled={markAll.isPending}
              >
                Mark all read
              </Button>
            </div>
          </div>
          <QueryState
            query={query}
            loadingLabel="Loading your messages…"
            isEmpty={(body) => body.data.length === 0}
            empty={
              <EmptyState
                title="No messages"
                message="Order, payment and delivery updates will appear here."
              />
            }
          >
            {(body) => (
              <>
                <p className="mb-4 text-sm text-muted-foreground" aria-live="polite">
                  {body.meta.unread} unread
                </p>
                <ul className="space-y-3">
                  {body.data.map((n) => (
                    <li
                      key={n.id}
                      className={`flex items-start justify-between gap-4 rounded-2xl border p-4 ${n.read ? 'bg-card' : 'border-primary/40 bg-secondary/40'}`}
                    >
                      <div>
                        <p className="font-semibold">
                          {!n.read && <span className="sr-only">Unread: </span>}
                          {n.subject}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          <time dateTime={n.createdAt}>
                            {new Date(n.createdAt).toLocaleString('en-PK')}
                          </time>
                        </p>
                      </div>
                      {!n.read && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => markRead.mutate(n.id)}
                          aria-label={`Mark read: ${n.subject}`}
                        >
                          Mark read
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </QueryState>
        </RequireRole>
      </div>
    </Layout>
  );
}
