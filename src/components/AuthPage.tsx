import React, { useState } from 'react';
import { ArrowLeft, Briefcase, CheckCircle2, KeyRound, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { BrandLogo, ErrorBanner } from './ui/Common.tsx';
import type { AppView } from '../types.ts';

interface AuthPageProps {
  initialMode?: 'signin' | 'signup' | 'forgot';
  initialRole?: 'recruiter' | 'candidate';
  onNavigate: (view: AppView) => void;
  onAuthComplete: (role: 'recruiter' | 'candidate') => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'signup',
  initialRole = 'candidate',
  onNavigate,
  onAuthComplete,
}) => {
  const {
    user,
    loginWithEmail,
    registerWithEmail,
    completePendingRole,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>(initialMode);
  const [role, setRole] = useState<'recruiter' | 'candidate'>(initialRole);
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [recoveryRequested, setRecoveryRequested] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Pending account role completion state
  if (user && user.role === 'pending') {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-[#E4E2DA] rounded-xl p-8 space-y-6">
          <div>
            <div className="mb-4 flex justify-center">
              <BrandLogo variant="stacked" />
            </div>
            <p className="text-xs font-medium text-[#4E9A91]">Account Setup</p>
            <h1 className="text-2xl font-bold text-[#17243A] mt-1">
              Choose how you use SPARS
            </h1>
            <p className="text-sm text-[#526783] mt-1">
              Signed in as {user.email}. Select your workspace role to continue.
            </p>
          </div>

          <ErrorBanner message={error} onDismiss={() => setError(null)} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setRole('recruiter')}
              className={`p-4 rounded-xl border text-left transition-colors ${
                role === 'recruiter'
                  ? 'border-[#17243A] bg-[#F7F6F2]'
                  : 'border-[#E4E2DA] hover:border-[#526783]'
              }`}
            >
              <Briefcase className="w-5 h-5 text-[#17243A] mb-2" />
              <p className="text-sm font-semibold text-[#17243A]">I Want to Hire</p>
              <p className="text-xs text-[#7A8491] mt-1">
                Post roles, upload resumes, and rank applicants.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setRole('candidate')}
              className={`p-4 rounded-xl border text-left transition-colors ${
                role === 'candidate'
                  ? 'border-[#17243A] bg-[#F7F6F2]'
                  : 'border-[#E4E2DA] hover:border-[#526783]'
              }`}
            >
              <User className="w-5 h-5 text-[#4E9A91] mb-2" />
              <p className="text-sm font-semibold text-[#17243A]">I Want to Work</p>
              <p className="text-xs text-[#7A8491] mt-1">
                Upload resumes, browse roles, and track match feedback.
              </p>
            </button>
          </div>

          {role === 'recruiter' && (
            <div>
              <label className="block text-xs font-medium text-[#263238] mb-1.5">
                Company Name
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. IndusGrid Systems"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
              />
            </div>
          )}

          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const updated = await completePendingRole(role, companyName);
                onAuthComplete(
                  updated.role === 'recruiter' ? 'recruiter' : 'candidate'
                );
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to save role.');
              } finally {
                setBusy(false);
              }
            }}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors disabled:opacity-60"
          >
            {busy ? 'Setting up workspace...' : 'Continue to Dashboard'}
          </button>
        </div>
      </div>
    );
  }

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'signin') {
        const loggedIn = await loginWithEmail(email, password);
        onAuthComplete(
          loggedIn.role === 'recruiter' ? 'recruiter' : 'candidate'
        );
      } else if (mode === 'signup') {
        const created = await registerWithEmail({
          email,
          password,
          fullName,
          role,
          companyName: role === 'recruiter' ? companyName : undefined,
        });
        onAuthComplete(created.role === 'recruiter' ? 'recruiter' : 'candidate');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (!recoveryRequested) {
        const res = await apiFetch<{ message: string }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          }
        );
        setNotice(res.message);
        setRecoveryRequested(true);
      } else {
        const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, token: recoveryToken, newPassword }),
        });
        setNotice(res.message);
        setRecoveryRequested(false);
        setRecoveryToken('');
        setNewPassword('');
        setMode('signin');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password recovery failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] flex flex-col justify-between p-6">
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between">
        <button
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#526783] hover:text-[#17243A]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to SPARS</span>
        </button>
      </div>

      <div className="max-w-md w-full mx-auto my-8 bg-white border border-[#E4E2DA] rounded-xl p-8">
        <div className="mb-5 flex justify-center">
          <BrandLogo variant="stacked" />
        </div>
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[#17243A]">
            {mode === 'signin'
              ? 'Sign in to your account'
              : mode === 'signup'
              ? 'Create your SPARS account'
              : 'Reset your password'}
          </h1>
          <p className="text-sm text-[#7A8491] mt-1">
            {mode === 'signin'
              ? 'Access your recruiter pipeline or candidate workspace.'
              : mode === 'signup'
              ? 'Select your role to launch a tailored dashboard.'
              : 'Verify your email and set a new account password.'}
          </p>
        </div>

        {mode !== 'forgot' && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F7F6F2] rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'signup'
                  ? 'bg-white text-[#17243A] shadow-sm'
                  : 'text-[#526783] hover:text-[#17243A]'
              }`}
            >
              Get Started
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'signin'
                  ? 'bg-white text-[#17243A] shadow-sm'
                  : 'text-[#526783] hover:text-[#17243A]'
              }`}
            >
              Sign In
            </button>
          </div>
        )}

        <div className="space-y-4">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          {notice && (
            <div className="flex items-start gap-2.5 bg-[#ECFDF5] border border-[#BBF7D0] text-[#166534] px-4 py-3 rounded-lg text-sm">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p>{notice}</p>
              </div>
            </div>
          )}

          {mode === 'forgot' ? (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#263238] mb-1.5">
                  Account Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.in"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                />
              </div>

              {recoveryRequested && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#263238] mb-1.5">
                      Recovery Token
                    </label>
                    <input
                      type="text"
                      required
                      value={recoveryToken}
                      onChange={(e) => setRecoveryToken(e.target.value)}
                      placeholder="Paste recovery token"
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#263238] mb-1.5">
                      New Password (8+ characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {recoveryRequested ? 'Update Password' : 'Request Recovery Token'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setRecoveryRequested(false);
                  setError(null);
                  setNotice(null);
                }}
                className="w-full text-xs font-medium text-[#526783] hover:text-[#17243A]"
              >
                Return to Sign In
              </button>
            </form>
          ) : (
            <>
              {mode === 'signup' && (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRole('recruiter')}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      role === 'recruiter'
                        ? 'border-[#17243A] bg-[#F7F6F2]'
                        : 'border-[#E4E2DA] hover:border-[#526783]'
                    }`}
                  >
                    <Briefcase className="w-4 h-4 text-[#17243A] mb-1.5" />
                    <p className="text-xs font-semibold text-[#17243A]">
                      I Want to Hire
                    </p>
                    <p className="text-[11px] text-[#7A8491] mt-0.5">
                      For recruiters & teams
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('candidate')}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      role === 'candidate'
                        ? 'border-[#17243A] bg-[#F7F6F2]'
                        : 'border-[#E4E2DA] hover:border-[#526783]'
                    }`}
                  >
                    <User className="w-4 h-4 text-[#4E9A91] mb-1.5" />
                    <p className="text-xs font-semibold text-[#17243A]">
                      I Want to Work
                    </p>
                    <p className="text-[11px] text-[#7A8491] mt-0.5">
                      For job seekers
                    </p>
                  </button>
                </div>
              )}

              <form onSubmit={handleEmailSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div>
                    <label className="block text-xs font-medium text-[#263238] mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                )}

                {mode === 'signup' && role === 'recruiter' && (
                  <div>
                    <label className="block text-xs font-medium text-[#263238] mb-1.5">
                      Company Name
                    </label>
                    <input
                      type="text"
                      required
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="IndusGrid Systems"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#263238] mb-1.5">
                    Work or Personal Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.in"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[#263238]">
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setError(null);
                        }}
                        className="text-xs font-medium text-[#4E9A91] hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors disabled:opacity-60"
                >
                  {busy
                    ? 'Please wait...'
                    : mode === 'signin'
                    ? 'Sign In'
                    : role === 'recruiter'
                    ? 'Create Recruiter Account'
                    : 'Create Candidate Account'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      <p className="text-center text-xs text-[#7A8491]">
        SPARS · Smart Profile Analysis and Resume Screening
      </p>
    </div>
  );
};
