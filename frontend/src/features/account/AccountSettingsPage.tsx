import { FormEvent, useState } from 'react';
import { updateOwnAccount } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export function AccountSettingsPage() {
  const activeUserName = useAppStore((state) => state.activeUserName);
  const activeUserPhone = useAppStore((state) => state.activeUserPhone);
  const updateAuthenticatedUser = useAppStore((state) => state.updateAuthenticatedUser);
  const pushToast = useAppStore((state) => state.pushToast);
  const [name, setName] = useState(activeUserName);
  const [phone, setPhone] = useState(activeUserPhone);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      const user = await updateOwnAccount({
        name: name.trim(),
        phone: phone.trim(),
        ...(newPassword ? { currentPassword, newPassword } : {}),
      });
      updateAuthenticatedUser(user);
      setCurrentPassword('');
      setNewPassword('');
      pushToast('Account settings saved.', 'ok');
    } catch (error: unknown) {
      console.error('Unable to update account settings.', error);
      pushToast(error instanceof Error ? error.message : 'Could not save account settings.', 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">Account settings</h1>
        <p className="mt-1 text-sm text-[#65706A]">
          Update your own contact details or change your password.
        </p>
      </div>
      <form onSubmit={submit} className="soft-card p-6 space-y-4">
        <label className="block text-[13px] font-semibold text-[#65706A]">
          Name
          <input
            required
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-1.5 w-full px-4 py-3 soft-input"
          />
        </label>
        <label className="block text-[13px] font-semibold text-[#65706A]">
          Phone
          <input
            required
            maxLength={40}
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            className="mt-1.5 w-full px-4 py-3 soft-input"
          />
        </label>
        <div className="border-t border-black/6 pt-4 space-y-4">
          <h2 className="text-[15px] font-bold text-[#151A18]">Change password</h2>
          <label className="block text-[13px] font-semibold text-[#65706A]">
            Current password
            <input
              type="password"
              required={Boolean(newPassword)}
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className="mt-1.5 w-full px-4 py-3 soft-input"
            />
          </label>
          <label className="block text-[13px] font-semibold text-[#65706A]">
            New password (12+ characters)
            <input
              type="password"
              minLength={12}
              maxLength={256}
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className="mt-1.5 w-full px-4 py-3 soft-input"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="pill-btn-black px-6 text-[14px] disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save account'}
        </button>
      </form>
    </div>
  );
}
