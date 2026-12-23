'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  User,
  Lock,
  Building2,
  Upload,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  ShieldCheck,
  Calendar,
  Mail,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SecureCompanyLogo } from './secure-company-logo';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

interface ProfileData {
  user: {
    id: string;
    email: string;
    role: string;
    isActive: boolean;
    isVerified: boolean;
    createdAt: string;
  };
  accountType: 'INDIVIDUAL' | 'TRAVEL_AGENCY' | 'CORPORATE' | 'SUPER_ADMIN';
  accountStatus: string;
  personal: {
    firstName: string;
    lastName: string;
    phone: string;
    addressLine1: string;
    city: string;
    state: string;
    country: string;
    postalCode: string;
  };
  membership: {
    id: string;
    isOwner: boolean;
    canBookWithWallet: boolean;
  } | null;
  company: {
    id: string;
    code: string;
    type: 'TRAVEL_AGENCY' | 'CORPORATE';
    status: string;
    name: string;
    legalName: string;
    registeredAddress: string;
    officeAddress: string;
    address: string;
    city: string;
    state: string;
    country: string;
    postalCode: string;
    contactEmail: string;
    contactPhone: string;
    website: string;
    registrationNumber: string;
    gstNumber: string;
    panNumber: string;
    taxId: string;
    contactPerson: string;
    contactDesignation: string;
    logoFileId: string | null;
    logoUrl: string | null;
    defaultCurrency: string;
    canEditCompany: boolean;
    updatedAt: string | null;
  } | null;
}

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  INDIVIDUAL: 'Individual Customer',
  TRAVEL_AGENCY: 'Travel Agency Partner',
  CORPORATE: 'Corporate Travel Program',
  SUPER_ADMIN: 'Super Administrator',
};

const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];

export function ProfileWorkspace() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Personal Profile form state
  const [personalForm, setPersonalForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    addressLine1: '',
    city: '',
    state: '',
    country: 'India',
    postalCode: '',
  });
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [personalMessage, setPersonalMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Change Password form state
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    next: false,
    confirm: false,
  });
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Company Profile form state (TRAVEL_AGENCY & CORPORATE only)
  const [companyForm, setCompanyForm] = useState({
    name: '',
    legalName: '',
    registeredAddress: '',
    officeAddress: '',
    city: '',
    state: '',
    country: 'India',
    postalCode: '',
    contactEmail: '',
    contactPhone: '',
    website: '',
    registrationNumber: '',
    gstNumber: '',
    taxId: '',
    contactPerson: '',
    contactDesignation: '',
  });
  const [savingCompany, setSavingCompany] = useState(false);
  const [companyMessage, setCompanyMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Company Logo staged upload state
  const [stagedLogoFile, setStagedLogoFile] = useState<File | null>(null);
  const [stagedLogoPreview, setStagedLogoPreview] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [removingLogo, setRemovingLogo] = useState(false);
  const [confirmRemoveLogoOpen, setConfirmRemoveLogoOpen] = useState(false);
  const redirectTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimeoutRef.current !== null) {
        window.clearTimeout(redirectTimeoutRef.current);
      }
    };
  }, []);
  const [logoMessage, setLogoMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const hydrateForms = useCallback((data: ProfileData) => {
    setProfile(data);
    setPersonalForm({
      firstName: data.personal.firstName || '',
      lastName: data.personal.lastName || '',
      phone: data.personal.phone || '',
      addressLine1: data.personal.addressLine1 || '',
      city: data.personal.city || '',
      state: data.personal.state || '',
      country: data.personal.country || 'India',
      postalCode: data.personal.postalCode || '',
    });

    if (data.company) {
      setCompanyForm({
        name: data.company.name || '',
        legalName: data.company.legalName || '',
        registeredAddress: data.company.registeredAddress || '',
        officeAddress: data.company.officeAddress || data.company.address || '',
        city: data.company.city || '',
        state: data.company.state || '',
        country: data.company.country || 'India',
        postalCode: data.company.postalCode || '',
        contactEmail: data.company.contactEmail || '',
        contactPhone: data.company.contactPhone || '',
        website: data.company.website || '',
        registrationNumber: data.company.registrationNumber || '',
        gstNumber: data.company.gstNumber || '',
        taxId: data.company.taxId || '',
        contactPerson: data.company.contactPerson || '',
        contactDesignation: data.company.contactDesignation || '',
      });
    }
  }, []);

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res: any = await apiClient.get('/profile');
      const data: ProfileData = res?.data || res;
      hydrateForms(data);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load profile details.');
    } finally {
      setLoading(false);
    }
  }, [hydrateForms]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    return () => {
      if (stagedLogoPreview) {
        window.URL.revokeObjectURL(stagedLogoPreview);
      }
    };
  }, [stagedLogoPreview]);

  const passwordChecks = useMemo(() => {
    const val = passwordForm.newPassword;
    return [
      { label: 'At least 10 characters', ok: val.length >= 10 },
      { label: 'Uppercase letter (A-Z)', ok: /[A-Z]/.test(val) },
      { label: 'Lowercase letter (a-z)', ok: /[a-z]/.test(val) },
      { label: 'Number (0-9)', ok: /[0-9]/.test(val) },
      { label: 'Special character', ok: /[^A-Za-z0-9]/.test(val) },
      {
        label: 'Passwords match',
        ok: Boolean(val) && val === passwordForm.confirmNewPassword,
      },
    ];
  }, [passwordForm.newPassword, passwordForm.confirmNewPassword]);

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    setPersonalMessage(null);
    if (
      !personalForm.firstName.trim() ||
      !personalForm.lastName.trim() ||
      personalForm.phone.trim().length < 6
    ) {
      setPersonalMessage({
        type: 'error',
        text: 'First name, last name, and a valid mobile number are required.',
      });
      return;
    }

    setSavingPersonal(true);
    try {
      const res: any = await apiClient.patch('/profile', {
        firstName: personalForm.firstName.trim(),
        lastName: personalForm.lastName.trim(),
        phone: personalForm.phone.trim(),
        addressLine1: personalForm.addressLine1.trim() || undefined,
        city: personalForm.city.trim() || undefined,
        state: personalForm.state.trim() || undefined,
        country: personalForm.country.trim() || undefined,
        postalCode: personalForm.postalCode.trim() || undefined,
      });
      const updated: ProfileData = res?.data || res;
      hydrateForms(updated);

      // Update cached local user name cleanly for sidebar greeting consistency
      if (typeof window !== 'undefined') {
        const cachedRaw = localStorage.getItem('oneworld_user');
        if (cachedRaw) {
          try {
            const cached = JSON.parse(cachedRaw);
            cached.firstName = updated.personal.firstName;
            cached.lastName = updated.personal.lastName;
            localStorage.setItem('oneworld_user', JSON.stringify(cached));
            window.dispatchEvent(new Event('oneworld-auth-changed'));
          } catch {
            // ignore storage parse issue
          }
        }
      }

      setPersonalMessage({ type: 'success', text: 'Personal profile details saved successfully.' });
    } catch (err: any) {
      setPersonalMessage({
        type: 'error',
        text: err?.message || 'Unable to update personal profile.',
      });
    } finally {
      setSavingPersonal(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);

    if (!passwordForm.currentPassword) {
      setPasswordMessage({ type: 'error', text: 'Please enter your current password.' });
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmNewPassword) {
      setPasswordMessage({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    if (!passwordChecks.every((c) => c.ok)) {
      setPasswordMessage({
        type: 'error',
        text: 'New password must meet all complexity requirements.',
      });
      return;
    }

    setSavingPassword(true);
    try {
      const res: any = await apiClient.post('/profile/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
        confirmPassword: passwordForm.confirmNewPassword,
      });
      const data = res?.data || res;

      setPasswordForm({
        currentPassword: '',
        newPassword: '',
        confirmNewPassword: '',
      });
      setPasswordMessage({
        type: 'success',
        text:
          data?.message ||
          'Password changed and active sessions revoked. Redirecting to sign in...',
      });

      redirectTimeoutRef.current = window.setTimeout(() => {
        localStorage.removeItem('oneworld_access_token');
        localStorage.removeItem('oneworld_refresh_token');
        localStorage.removeItem('oneworld_user');
        window.dispatchEvent(new Event('oneworld-auth-changed'));
        router.push('/login');
      }, 1800);
    } catch (err: any) {
      setPasswordMessage({
        type: 'error',
        text: err?.message || 'Failed to update password. Please verify your current password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setCompanyMessage(null);

    if (
      !companyForm.name.trim() ||
      !companyForm.country.trim() ||
      !companyForm.contactEmail.trim() ||
      companyForm.contactPhone.trim().length < 6
    ) {
      setCompanyMessage({
        type: 'error',
        text: 'Company name, country, contact email, and contact phone are required.',
      });
      return;
    }

    setSavingCompany(true);
    try {
      const res: any = await apiClient.patch('/profile/company', {
        name: companyForm.name.trim(),
        legalName: companyForm.legalName.trim() || undefined,
        registeredAddress: companyForm.registeredAddress.trim() || undefined,
        officeAddress: companyForm.officeAddress.trim() || undefined,
        address: companyForm.officeAddress.trim() || companyForm.registeredAddress.trim() || undefined,
        city: companyForm.city.trim() || undefined,
        state: companyForm.state.trim() || undefined,
        country: companyForm.country.trim(),
        postalCode: companyForm.postalCode.trim() || undefined,
        contactEmail: companyForm.contactEmail.trim(),
        contactPhone: companyForm.contactPhone.trim(),
        website: companyForm.website.trim() || undefined,
        registrationNumber: companyForm.registrationNumber.trim() || undefined,
        gstNumber: companyForm.gstNumber.trim() || undefined,
        taxId: companyForm.taxId.trim() || undefined,
        contactPerson: companyForm.contactPerson.trim() || undefined,
        contactDesignation: companyForm.contactDesignation.trim() || undefined,
      });
      const updatedCompany = res?.data || res;
      if (profile) {
        hydrateForms({ ...profile, company: updatedCompany });
      }
      setCompanyMessage({
        type: 'success',
        text: 'Company details saved. Future e-tickets will display the updated company details.',
      });
    } catch (err: any) {
      setCompanyMessage({
        type: 'error',
        text: err?.message || 'Unable to save company details.',
      });
    } finally {
      setSavingCompany(false);
    }
  };

  const handleSelectLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLogoMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_LOGO_TYPES.includes(file.type.toLowerCase())) {
      setLogoMessage({
        type: 'error',
        text: 'Unsupported image format. Please choose a PNG, JPEG, or WebP file.',
      });
      e.target.value = '';
      return;
    }

    if (file.size > MAX_LOGO_SIZE_BYTES) {
      setLogoMessage({
        type: 'error',
        text: 'Selected file exceeds the 2 MB maximum size limit.',
      });
      e.target.value = '';
      return;
    }

    if (stagedLogoPreview) {
      window.URL.revokeObjectURL(stagedLogoPreview);
    }
    setStagedLogoFile(file);
    setStagedLogoPreview(window.URL.createObjectURL(file));
  };

  const handleUploadStagedLogo = async () => {
    if (!stagedLogoFile) return;
    setLogoMessage(null);
    setUploadingLogo(true);

    try {
      const formData = new FormData();
      formData.append('file', stagedLogoFile);

      const token =
        typeof window !== 'undefined'
          ? window.localStorage.getItem('oneworld_access_token')
          : null;
      const baseUrl =
        process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

      const response = await fetch(`${baseUrl}/profile/company/logo`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
        credentials: 'include',
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.message || 'Logo upload failed.');
      }

      const updatedCompany = payload?.data || payload;
      if (profile && updatedCompany) {
        hydrateForms({ ...profile, company: updatedCompany });
      }
      if (stagedLogoPreview) {
        window.URL.revokeObjectURL(stagedLogoPreview);
      }
      setStagedLogoFile(null);
      setStagedLogoPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      setLogoMessage({
        type: 'success',
        text: 'Company logo uploaded securely and applied for future E-Ticket PDFs.',
      });
    } catch (err: any) {
      setLogoMessage({
        type: 'error',
        text: err?.message || 'Unable to upload company logo.',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleCancelStagedLogo = () => {
    if (stagedLogoPreview) {
      window.URL.revokeObjectURL(stagedLogoPreview);
    }
    setStagedLogoFile(null);
    setStagedLogoPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemoveLogo = async () => {
    setLogoMessage(null);
    setRemovingLogo(true);
    try {
      const res: any = await apiClient.delete('/profile/company/logo');
      const updatedCompany = res?.data || res;
      if (profile && updatedCompany) {
        hydrateForms({ ...profile, company: updatedCompany });
      }
      handleCancelStagedLogo();
      setLogoMessage({
        type: 'success',
        text: 'Company logo removed. Previously issued E-Tickets retain their historical snapshot.',
      });
      setConfirmRemoveLogoOpen(false);
    } catch (err: any) {
      setLogoMessage({
        type: 'error',
        text: err?.message || 'Unable to remove company logo.',
      });
    } finally {
      setRemovingLogo(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto p-6 sm:p-8 space-y-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 flex items-center gap-3 text-slate-600 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-brand-700" />
          <span>Loading account profile...</span>
        </div>
      </div>
    );
  }

  if (loadError || !profile) {
    return (
      <div className="max-w-5xl mx-auto p-6 sm:p-8">
        <div className="bg-white rounded-2xl border border-rose-200 p-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-rose-700 text-sm font-medium">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{loadError || 'Profile unavailable.'}</span>
          </div>
          <Button variant="outline" size="sm" onClick={fetchProfile}>
            <RefreshCw className="w-4 h-4 mr-1.5" /> Retry
          </Button>
        </div>
      </div>
    );
  }

  const isB2BCompany =
    profile.accountType === 'TRAVEL_AGENCY' || profile.accountType === 'CORPORATE';
  const createdFormatted = new Date(profile.user.createdAt).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Summary Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-4">
          {isB2BCompany && profile.company ? (
            <SecureCompanyLogo
              logoUrl={profile.company.logoUrl}
              previewUrl={stagedLogoPreview}
              companyName={profile.company.name}
              sizeClass="w-16 h-16"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-slate-900 text-white flex items-center justify-center font-black text-lg shrink-0">
              {`${profile.personal.firstName?.[0] || ''}${profile.personal.lastName?.[0] || ''}`.toUpperCase() || 'OW'}
            </div>
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                {profile.personal.firstName} {profile.personal.lastName}
              </h1>
              <Badge className="bg-brand-50 text-brand-800 border border-brand-200 text-[11px] font-semibold">
                {ACCOUNT_TYPE_LABELS[profile.accountType] || profile.accountType}
              </Badge>
              <Badge
                className={
                  profile.accountStatus === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px]'
                    : 'bg-amber-50 text-amber-800 border border-amber-200 text-[11px]'
                }
              >
                {profile.accountStatus}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" />
                {profile.user.email}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Member since {createdFormatted}
              </span>
              {profile.company && (
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <Building2 className="w-3.5 h-3.5" />
                  {profile.company.name} ({profile.company.code})
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="text-xs text-slate-500 flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 self-start md:self-auto">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Role & permissions managed by platform</span>
        </div>
      </div>

      {/* Personal Profile Card */}
      <form
        onSubmit={handleSavePersonal}
        className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Personal Profile</h2>
              <p className="text-xs text-slate-500">
                Manage your personal contact information and billing address details.
              </p>
            </div>
          </div>
        </div>

        {personalMessage && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              personalMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {personalMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{personalMessage.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              First Name *
            </label>
            <input
              type="text"
              value={personalForm.firstName}
              onChange={(e) => setPersonalForm((p) => ({ ...p, firstName: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Last Name *
            </label>
            <input
              type="text"
              value={personalForm.lastName}
              onChange={(e) => setPersonalForm((p) => ({ ...p, lastName: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email Address (Verified Identity)
            </label>
            <input
              type="email"
              value={profile.user.email}
              disabled
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500 cursor-not-allowed"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Email changes require verification and support approval.
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Mobile Number
            </label>
            <input
              type="tel"
              value={personalForm.phone}
              onChange={(e) => setPersonalForm((p) => ({ ...p, phone: e.target.value }))}
              placeholder="+91 98XXXXXXXX"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Street Address
            </label>
            <input
              type="text"
              value={personalForm.addressLine1}
              onChange={(e) => setPersonalForm((p) => ({ ...p, addressLine1: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">City</label>
            <input
              type="text"
              value={personalForm.city}
              onChange={(e) => setPersonalForm((p) => ({ ...p, city: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              State / Province
            </label>
            <input
              type="text"
              value={personalForm.state}
              onChange={(e) => setPersonalForm((p) => ({ ...p, state: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Country</label>
            <input
              type="text"
              value={personalForm.country}
              onChange={(e) => setPersonalForm((p) => ({ ...p, country: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Postal / ZIP Code
            </label>
            <input
              type="text"
              value={personalForm.postalCode}
              onChange={(e) => setPersonalForm((p) => ({ ...p, postalCode: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={savingPersonal} className="px-5">
            {savingPersonal ? 'Saving...' : 'Save Personal Details'}
          </Button>
        </div>
      </form>

      {/* Company Profile & Logo Management (TRAVEL_AGENCY & CORPORATE ONLY) */}
      {isB2BCompany && profile.company && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {profile.company.type === 'TRAVEL_AGENCY'
                    ? 'Travel Agency Profile & E-Ticket Branding'
                    : 'Corporate Company Profile & E-Ticket Branding'}
                </h2>
                <p className="text-xs text-slate-500">
                  Company details and uploaded logo appear prominently in the primary header of your downloadable flight E-Ticket PDFs.
                </p>
              </div>
            </div>
            <Badge className="bg-slate-100 text-slate-700 font-mono text-[11px]">
              {profile.company.code}
            </Badge>
          </div>

          {!profile.company.canEditCompany && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Only the primary company account owner can edit company profile fields or update the company logo.
              </span>
            </div>
          )}

          {/* Company Logo Upload / Preview / Replace / Remove */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <SecureCompanyLogo
                logoUrl={profile.company.logoUrl}
                previewUrl={stagedLogoPreview}
                companyName={profile.company.name}
                sizeClass="w-28 h-20"
              />
              <div className="flex-1 space-y-1.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">Company Brand Logo</h3>
                  {stagedLogoFile && (
                    <Badge className="bg-amber-100 text-amber-800 text-[10px]">
                      Preview ready — click Upload to save
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Accepted formats: PNG, JPEG, or WebP up to 2 MB. Previously issued tickets preserve their original historical branding.
                </p>

                {profile.company.canEditCompany && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleSelectLogoFile}
                      className="hidden"
                      aria-label="Select company logo image"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingLogo || removingLogo}
                    >
                      <Upload className="w-3.5 h-3.5 mr-1.5" />
                      {profile.company.logoUrl ? 'Replace Logo' : 'Choose Logo'}
                    </Button>

                    {stagedLogoFile && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleUploadStagedLogo}
                          disabled={uploadingLogo}
                        >
                          {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleCancelStagedLogo}
                          disabled={uploadingLogo}
                        >
                          Cancel Preview
                        </Button>
                      </>
                    )}

                    {profile.company.logoUrl && !stagedLogoFile && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        isLoading={removingLogo}
                        onClick={() => setConfirmRemoveLogoOpen(true)}
                        disabled={removingLogo || uploadingLogo}
                        className="text-rose-700 border-rose-200 hover:bg-rose-50"
                      >
                        {!removingLogo && <Trash2 className="w-3.5 h-3.5 shrink-0" />}
                        <span>{removingLogo ? 'Removing...' : 'Remove Logo'}</span>
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {logoMessage && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  logoMessage.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {logoMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{logoMessage.text}</span>
              </div>
            )}
          </div>

          {/* Company Details Form */}
          <form onSubmit={handleSaveCompany} className="space-y-4">
            {companyMessage && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  companyMessage.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {companyMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{companyMessage.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Company Display Name *
                </label>
                <input
                  type="text"
                  value={companyForm.name}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, name: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Legal Registered Name
                </label>
                <input
                  type="text"
                  value={companyForm.legalName}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, legalName: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Registered Address
                </label>
                <input
                  type="text"
                  value={companyForm.registeredAddress}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) =>
                    setCompanyForm((c) => ({ ...c, registeredAddress: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Office Address
                </label>
                <input
                  type="text"
                  value={companyForm.officeAddress}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) =>
                    setCompanyForm((c) => ({ ...c, officeAddress: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">City</label>
                <input
                  type="text"
                  value={companyForm.city}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, city: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  State / Province
                </label>
                <input
                  type="text"
                  value={companyForm.state}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, state: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Country
                </label>
                <input
                  type="text"
                  value={companyForm.country}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, country: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Postal / ZIP Code
                </label>
                <input
                  type="text"
                  value={companyForm.postalCode}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, postalCode: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Official Contact Email
                </label>
                <input
                  type="email"
                  value={companyForm.contactEmail}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, contactEmail: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Official Contact Phone
                </label>
                <input
                  type="tel"
                  value={companyForm.contactPhone}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, contactPhone: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Website URL
                </label>
                <input
                  type="url"
                  placeholder="https://example.com"
                  value={companyForm.website}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, website: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Registration / IATA Number
                </label>
                <input
                  type="text"
                  value={companyForm.registrationNumber}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) =>
                    setCompanyForm((c) => ({ ...c, registrationNumber: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  GST Number (Optional)
                </label>
                <input
                  type="text"
                  value={companyForm.gstNumber}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, gstNumber: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tax ID / VAT / EIN (Optional)
                </label>
                <input
                  type="text"
                  value={companyForm.taxId}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, taxId: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Primary Contact Person
                </label>
                <input
                  type="text"
                  value={companyForm.contactPerson}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) => setCompanyForm((c) => ({ ...c, contactPerson: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Contact Designation
                </label>
                <input
                  type="text"
                  value={companyForm.contactDesignation}
                  disabled={!profile.company.canEditCompany}
                  onChange={(e) =>
                    setCompanyForm((c) => ({ ...c, contactDesignation: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                />
              </div>
            </div>

            {profile.company.canEditCompany && (
              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={savingCompany} className="px-5">
                  {savingCompany ? 'Saving...' : 'Save Company Profile'}
                </Button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Change Password Card */}
      <form
        onSubmit={handleChangePassword}
        className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Change Password</h2>
            <p className="text-xs text-slate-500">
              Changing your password invalidates active refresh sessions and requires signing back in.
            </p>
          </div>
        </div>

        {passwordMessage && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              passwordMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {passwordMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{passwordMessage.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Current Password
            </label>
            <div className="relative">
              <input
                type={showPasswords.current ? 'text' : 'password'}
                value={passwordForm.currentPassword}
                onChange={(e) =>
                  setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))
                }
                autoComplete="current-password"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 pr-10 text-sm text-slate-900"
                required
              />
              <button
                type="button"
                onClick={() => setShowPasswords((s) => ({ ...s, current: !s.current }))}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                aria-label="Toggle current password visibility"
              >
                {showPasswords.current ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              New Password
            </label>
            <div className="relative">
              <input
                type={showPasswords.next ? 'text' : 'password'}
                value={passwordForm.newPassword}
                onChange={(e) =>
                  setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))
                }
                autoComplete="new-password"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 pr-10 text-sm text-slate-900"
                required
              />
              <button
                type="button"
                onClick={() => setShowPasswords((s) => ({ ...s, next: !s.next }))}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                aria-label="Toggle new password visibility"
              >
                {showPasswords.next ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Confirm New Password
            </label>
            <div className="relative">
              <input
                type={showPasswords.confirm ? 'text' : 'password'}
                value={passwordForm.confirmNewPassword}
                onChange={(e) =>
                  setPasswordForm((p) => ({ ...p, confirmNewPassword: e.target.value }))
                }
                autoComplete="new-password"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 pr-10 text-sm text-slate-900"
                required
              />
              <button
                type="button"
                onClick={() => setShowPasswords((s) => ({ ...s, confirm: !s.confirm }))}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                aria-label="Toggle confirm password visibility"
              >
                {showPasswords.confirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Security policy checklist */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
          {passwordChecks.map((rule) => (
            <div
              key={rule.label}
              className={`text-[11px] flex items-center gap-1.5 ${
                rule.ok ? 'text-emerald-700 font-medium' : 'text-slate-400'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{rule.label}</span>
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-2">
          <Button type="submit" variant="outline" isLoading={savingPassword} className="px-5">
            {savingPassword ? 'Updating Password...' : 'Update Password'}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmRemoveLogoOpen}
        title="Remove Company Logo?"
        description="Your company logo will be removed from future E-Tickets and portal branding. Previously issued E-Tickets keep their historical logo snapshot."
        confirmLabel="Remove Logo"
        variant="destructive"
        isLoading={removingLogo}
        onConfirm={handleRemoveLogo}
        onCancel={() => setConfirmRemoveLogoOpen(false)}
      />
    </div>
  );
}
