import {
  ArrowLeft,
  CheckCircle2,
  Database,
  FileText,
  KeyRound,
  Lock,
  Scale,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { Language } from '../types';

interface PrivacyPolicyViewProps {
  lang: Language;
  section: 'privacy' | 'terms';
  onSwitchSection: (section: 'privacy' | 'terms') => void;
  onBackHome: () => void;
}

export function PrivacyPolicyView({
  lang,
  section,
  onSwitchSection,
  onBackHome,
}: PrivacyPolicyViewProps) {
  const isBn = lang === 'bn';

  return (
    <article className="max-w-4xl mx-auto space-y-6">
      {/* Top Header & Section Switcher */}
      <div className="bg-white dark:bg-[#0F1522] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isBn ? 'আপলোড পেজে ফিরে যান' : 'Back to Upload'}</span>
          </button>

          <div
            role="tablist"
            aria-label="Legal documents"
            className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 p-1 bg-slate-50 dark:bg-slate-900/60"
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === 'privacy'}
              onClick={() => onSwitchSection('privacy')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                section === 'privacy'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isBn ? 'প্রাইভেসি পলিসি' : 'Privacy Policy'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'terms'}
              onClick={() => onSwitchSection('terms')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                section === 'terms'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isBn ? 'ব্যবহারের শর্তাবলি' : 'Terms of Service'}
            </button>
          </div>
        </div>

        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/20 flex items-center justify-center shrink-0">
            {section === 'privacy' ? (
              <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            ) : (
              <Scale className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
              {section === 'privacy'
                ? isBn
                  ? 'PicURL প্রাইভেসি পলিসি'
                  : 'PicURL Privacy Policy'
                : isBn
                  ? 'PicURL ব্যবহারের শর্তাবলি'
                  : 'PicURL Terms of Service'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {section === 'privacy'
                ? isBn
                  ? 'আমরা কীভাবে আপনার ফাইল, প্রাইভেসি, গুগল লগইন এবং ডেভেলপার API কী নিরাপদ রাখি তার সম্পূর্ণ বিবরণ।'
                  : 'How PicURL protects your uploaded files, browser privacy, Google account sign-in, and persistent developer API keys.'
                : isBn
                  ? 'PicURL ফাইল হোস্টিং, ইমেজ স্টুডিও ও ডেভেলপার REST API ব্যবহারের নিয়মাবলি এবং গ্রহণযোগ্য ব্যবহারের নীতি।'
                  : 'Acceptable use guidelines, content ownership, and service terms for PicURL file hosting, Image Studio, and REST API.'}
            </p>
            <p className="mt-2 text-xs font-mono text-slate-400 dark:text-slate-500">
              {isBn
                ? 'পরিচালনায়: Code Garage · ডেভেলপার: SM Developer · সর্বশেষ আপডেট: ডিসেম্বর ২০২৬'
                : 'Operated by Code Garage · Developer: SM Developer · Last updated: December 2026'}
            </p>
          </div>
        </div>
      </div>

      {section === 'privacy' ? (
        <div className="space-y-4">
          {/* Quick Trust Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="bg-white dark:bg-[#0F1522] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mb-2" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isBn ? 'শূন্য ডেটা বিক্রি' : 'Zero Data Selling'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {isBn
                  ? 'আমরা কখনোই আপনার ব্যক্তিগত তথ্য, ইমেইল বা আপলোড করা ফাইল কোনো থার্ড-পার্টি বিজ্ঞাপনদাতার কাছে বিক্রি করি না।'
                  : 'We never sell, rent, or trade your personal details, email address, or uploaded files to third-party advertisers.'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0F1522] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400 mb-2" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isBn ? 'সম্পূর্ণ ইউজার কন্ট্রোল' : 'Full User Control'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {isBn
                  ? 'আপনি যেকোনো সময় আপনার ফাইল, লিংক এক্সপায়ারি এবং API কী এক ক্লিকেই স্থায়ীভাবে ডিলিট করতে পারবেন।'
                  : 'You control expiration timers and can permanently delete your hosted files or revoke API keys at any time.'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0F1522] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 mb-2" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isBn ? 'EXIF ও লোকেশন সুরক্ষা' : 'EXIF & GPS Stripping'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {isBn
                  ? 'ইমেজ স্টুডিওতে ছবি প্রসেস করলে ক্যামেরা ও GPS লোকেশন মেটাডেটা ব্রাউজারেই স্বয়ংক্রিয়ভাবে মুছে যায়।'
                  : 'Image Studio processes photos locally in your browser and automatically strips camera and GPS EXIF metadata.'}
              </p>
            </div>
          </div>

          {/* Detailed Policy Sections */}
          <div className="bg-white dark:bg-[#0F1522] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            <section className="p-6 space-y-2.5">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{isBn ? '১. আমরা কী তথ্য সংগ্রহ করি' : '1. Information We Collect'}</span>
              </h2>
              <div className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 space-y-2">
                <p>
                  {isBn
                    ? 'গেস্ট আপলোডের ক্ষেত্রে PicURL কোনো ইমেইল, পাসওয়ার্ড বা অ্যাকাউন্ট তথ্য সংগ্রহ করে না। আপনি লগইন ছাড়াই ছবি, ভিডিও, APK, ZIP বা যেকোনো ফাইল আপলোড করে সরাসরি URL তৈরি করতে পারবেন।'
                    : 'For guest uploads, PicURL does not collect your name, email address, or password. You can upload images, videos, APKs, archives, and documents to generate direct CDN links without signing in.'}
                </p>
                <p>
                  {isBn
                    ? 'আপনি যদি ডেভেলপার API কী তৈরি করতে বা সব ডিভাইসে ফাইল হিস্ট্রি সিঙ্ক করতে Google Sign-In ব্যবহার করেন, তাহলে Firebase Authentication-এর মাধ্যমে কেবল আপনার Google UID, প্রদর্শিত নাম, ইমেইল এবং প্রোফাইল ছবি নিরাপদভাবে সংরক্ষিত হয়।'
                    : 'If you choose to sign in with Google to create persistent developer API keys or sync file history across devices, Firebase Authentication securely provides only your Google UID, display name, email address, and profile avatar.'}
                </p>
              </div>
            </section>

            <section className="p-6 space-y-2.5">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>
                  {isBn
                    ? '২. ফাইল হোস্টিং, APK অটো-ডিটেক্ট ও নিরাপত্তা'
                    : '2. File Storage, APK Inspection & Security'}
                </span>
              </h2>
              <div className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 space-y-2">
                <p>
                  {isBn
                    ? 'আপলোড করা প্রতিটি ফাইল একটি ইউনিক র‍্যান্ডম আইডি এবং SHA-256 চেকসামসহ সংরক্ষিত হয়। আমাদের সার্ভার নিরাপদ HTTP সিকিউরিটি হেডার (X-Content-Type-Options, Content-Security-Policy, HTTPS ট্রান্সপোর্ট) ব্যবহার করে।'
                    : 'Every uploaded file receives a randomized identifier and SHA-256 integrity hash. Direct file URLs are served with strict security headers (X-Content-Type-Options, Content-Security-Policy, and HTTPS transport).'}
                </p>
                <p>
                  {isBn
                    ? 'APK অটো-ডিটেক্ট চালু থাকলে PicURL কেবল AndroidManifest.xml-এর বাইনারি হেডার স্ট্যাটিকভাবে পড়ে প্যাকেজ নাম, ভার্সন কোড, ভার্সন নেম ও SDK তথ্য বের করে—কোনো APK বা এক্সিকিউটেবল ফাইল কখনোই সার্ভারে রান করা হয় না।'
                    : 'When APK Auto-Detect is enabled, PicURL performs static, read-only parsing of the binary AndroidManifest.xml header to extract package name, version code, version name, and SDK levels. Uploaded APK or archive binaries are never executed on our servers.'}
                </p>
              </div>
            </section>

            <section className="p-6 space-y-2.5">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>
                  {isBn
                    ? '৩. ফাইল সংরক্ষণ, এক্সপায়ারি ও ডিলিট করার অধিকার'
                    : '3. Data Retention, Link Expiry & Deletion Rights'}
                </span>
              </h2>
              <div className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 space-y-2">
                <p>
                  {isBn
                    ? 'আপনি প্রতিটি ফাইলের জন্য স্থায়ী (Never Expire) অথবা স্বয়ংক্রিয় ডিলিট মেয়াদ (৫ মিনিট থেকে ৭ দিন) সেট করতে পারবেন। নির্ধারিত সময় শেষ হলে ফাইল ও এর লিংক স্বয়ংক্রিয়ভাবে সার্ভার থেকে মুছে যায়।'
                    : 'You choose whether each uploaded file stays permanent (Never Expire) or auto-deletes after a timer (5 minutes up to 7 days). Expired files and their URLs are automatically purged from storage.'}
                </p>
                <p>
                  {isBn
                    ? 'এছাড়াও স্টোরেজ ড্যাশবোর্ড বা DELETE API এন্ডপয়েন্ট ব্যবহার করে যেকোনো সময় আপনি আপনার ফাইল এবং API কী স্থায়ীভাবে ডিলিট করতে পারবেন।'
                    : 'You may also permanently delete any uploaded file or revoke any API key immediately from your Storage dashboard, API page, or via the authenticated DELETE REST endpoint.'}
                </p>
              </div>
            </section>

            <section className="p-6 space-y-2.5">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>
                  {isBn
                    ? '৪. ব্রাউজার স্টোরেজ, কুকি ও থার্ড-পার্টি সার্ভিস'
                    : '4. Local Storage, Cookies & Third-Party Services'}
                </span>
              </h2>
              <div className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 space-y-2">
                <p>
                  {isBn
                    ? 'PicURL আপনার ডার্ক/লাইট থিম, বাংলা/ইংরেজি ভাষা এবং লোকাল আপলোড হিস্ট্রি মনে রাখার জন্য ব্রাউজারের localStorage ও IndexedDB ব্যবহার করে। আমরা কোনো থার্ড-পার্টি অ্যাড ট্র্যাকার বা ক্রস-সাইট ট্র্যাকিং কুকি ব্যবহার করি না।'
                    : 'PicURL uses browser localStorage and IndexedDB solely to remember your theme preference, language choice, and local upload history. We do not embed third-party ad trackers or cross-site tracking pixels.'}
                </p>
                <p>
                  {isBn
                    ? 'লগইন করা ইউজারদের API কী এবং মেটাডেটা সিঙ্কের জন্য Google Firebase (Authentication ও Cloud Firestore) ব্যবহৃত হয়, যা কঠোর ইউজার-মালিকানাধীন সিকিউরিটি রুলস দিয়ে সুরক্ষিত।'
                    : 'For signed-in users, Google Firebase (Authentication and Cloud Firestore) stores your API keys and file metadata under strict per-user security rules so only your authenticated account can read or modify your records.'}
                </p>
              </div>
            </section>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0F1522] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
          <section className="p-6 space-y-2.5">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{isBn ? '১. গ্রহণযোগ্য ব্যবহার' : '1. Acceptable Use Policy'}</span>
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isBn
                ? 'PicURL বৈধ ছবি, ভিডিও, ডকুমেন্ট, ওপেন-সোর্স আর্কাইভ এবং অনুমোদিত অ্যান্ড্রয়েড APK হোস্ট ও ডিস্ট্রিবিউট করার জন্য তৈরি। ম্যালওয়্যার, ফিশিং পেজ, অবৈধ কন্টেন্ট বা কপিরাইট লঙ্ঘনকারী ফাইল আপলোড করা সম্পূর্ণ নিষিদ্ধ।'
                : 'PicURL is provided for hosting legitimate images, media, documents, archives, and authorized Android APK builds. Uploading malware, phishing assets, illegal content, or unauthorized copyrighted material is strictly prohibited.'}
            </p>
          </section>

          <section className="p-6 space-y-2.5">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{isBn ? '২. ডেভেলপার API ও ন্যায্য ব্যবহার' : '2. Developer API & Fair Usage'}</span>
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isBn
                ? 'আপনার তৈরি করা API কী গোপন রাখা আপনার দায়িত্ব। অপব্যবহার বা স্প্যাম রোধে সার্ভার-সাইড রেট লিমিট প্রযোজ্য থাকে। কোনো কী ফাঁস হয়ে গেলে API পেজ থেকে সাথে সাথে তা ডিলিট করে নতুন কী তৈরি করুন।'
                : 'You are responsible for keeping your generated API keys confidential. Reasonable rate limits protect platform stability against automated abuse. If a key is ever exposed, revoke it immediately from the API page and mint a replacement.'}
            </p>
          </section>

          <section className="p-6 space-y-2.5">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Scale className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{isBn ? '৩. মালিকানা ও দায়বদ্ধতা' : '3. Content Ownership & Availability'}</span>
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isBn
                ? 'আপনি যেসব ফাইল আপলোড করেন তার সম্পূর্ণ মালিকানা আপনারই থাকে। PicURL কেবল দ্রুত স্টোরেজ ও ডিরেক্ট URL ডেলিভারি সুবিধা প্রদান করে। গুরুত্বপূর্ণ ফাইলের নিজস্ব ব্যাকআপ সংরক্ষণ করার পরামর্শ দেওয়া হচ্ছে।'
                : 'You retain 100% ownership and rights to every file you upload. PicURL operates as a fast storage and direct-link delivery service; we recommend maintaining independent backups of mission-critical files.'}
            </p>
          </section>
        </div>
      )}
    </article>
  );
}
