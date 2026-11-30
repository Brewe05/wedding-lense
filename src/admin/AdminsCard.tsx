import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { Crown, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { db } from '../firebase';
import { ADMIN_EMAILS } from '../defaults';
import { reportError, toast } from '../lib/toast';
import { cn, formatDateTime } from '../lib/utils';
import { Card, ConfirmButton, inputClass, smallBtn } from './fields';

interface AdminEntry {
  email: string;
  addedBy: string;
  addedAt: string;
}

const EMAIL_RE = /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/;

/** Lets any signed-in admin add or remove other admins. The owners are permanent. */
export function AdminsCard({ userEmail }: { userEmail: string }) {
  const me = userEmail.toLowerCase();
  const [admins, setAdmins] = useState<AdminEntry[]>([]);
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(
    () =>
      onSnapshot(
        collection(db, 'admins'),
        (snap) =>
          setAdmins(
            snap.docs.map((d) => ({ email: d.id, addedBy: '', addedAt: '', ...d.data() }) as AdminEntry).sort((a, b) => a.addedAt.localeCompare(b.addedAt)),
          ),
        (err) => reportError(err, 'Could not load the admin list'),
      ),
    [],
  );

  const clean = email.trim().toLowerCase();
  const valid = EMAIL_RE.test(clean);

  const add = async () => {
    if (!valid) return;
    if (ADMIN_EMAILS.includes(clean) || admins.some((a) => a.email === clean)) {
      toast(`${clean} is already an admin.`, 'info');
      setEmail('');
      return;
    }
    setSaving(true);
    try {
      await setDoc(doc(db, 'admins', clean), { email: clean, addedBy: me, addedAt: new Date().toISOString() });
      setEmail('');
      toast(`${clean} can now sign in with "Couple login" and edit the app.`, 'success');
    } catch (err) {
      reportError(err, 'Could not add the admin');
    } finally {
      setSaving(false);
    }
  };

  const remove = (a: AdminEntry) =>
    deleteDoc(doc(db, 'admins', a.email))
      .then(() => toast(`${a.email} is no longer an admin.`, 'success'))
      .catch((err) => reportError(err, 'Could not remove the admin'));

  const row = 'flex justify-between items-center gap-3 p-4 rounded-btn bg-warm-cream';

  return (
    <Card title="Admins" icon={<ShieldCheck size={20} />}>
      <p className="text-xs font-sans text-warm-muted -mt-3">
        Admins sign in with their Google account through <b>Couple login</b> and can change everything: design, texts, the story, photos, messages and this
        list. They apply to all your events.
      </p>

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          type="email"
          inputMode="email"
          autoComplete="off"
          placeholder="Their Google email (e.g. maid.of.honour@gmail.com)"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={cn(inputClass, 'flex-1 min-w-[220px]')}
        />
        <button type="submit" disabled={!valid || saving} className={cn(smallBtn, 'bg-warm-olive text-on-primary')}>
          <UserPlus size={14} /> Add admin
        </button>
      </form>
      {email.trim() && !valid && <p className="text-[11px] font-sans text-red-500 -mt-2">Type a full email address.</p>}

      <div className="grid gap-2">
        {ADMIN_EMAILS.map((e) => (
          <div key={e} className={row}>
            <div className="min-w-0">
              <p className="font-sans font-bold text-sm truncate">
                {e} {e === me && <span className="font-normal text-warm-muted">(you)</span>}
              </p>
              <p className="text-[10px] font-sans text-warm-muted">Owner: always an admin, cannot be removed</p>
            </div>
            <Crown size={16} className="text-warm-olive shrink-0" />
          </div>
        ))}
        {admins.map((a) => (
          <div key={a.email} className={row}>
            <div className="min-w-0">
              <p className="font-sans font-bold text-sm truncate">
                {a.email} {a.email === me && <span className="font-normal text-warm-muted">(you)</span>}
              </p>
              <p className="text-[10px] font-sans text-warm-muted">
                Added{a.addedBy ? ` by ${a.addedBy}` : ''}
                {a.addedAt ? ` · ${formatDateTime(a.addedAt)}` : ''}
              </p>
            </div>
            <ConfirmButton
              onConfirm={() => remove(a)}
              confirmLabel={a.email === me ? 'Remove yourself?' : 'Remove?'}
              className="p-1 text-red-400 hover:bg-red-50 rounded-lg shrink-0"
              title="Remove admin"
            >
              <Trash2 size={16} />
            </ConfirmButton>
          </div>
        ))}
      </div>
    </Card>
  );
}
