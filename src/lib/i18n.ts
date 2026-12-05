import type { Language } from '../types';

export interface Translations {
  nav: {
    upload: string;
    dashboard: string;
    optimizer: string;
    api: string;
    startUpload: string;
  };
  hero: {
    title: string;
    subtitle: string;
    dropTitle: string;
    dropSubtitle: string;
    browseFiles: string;
    pasteHint: string;
    trySamples: string;
    trySampleApk: string;
    loadingSamples: string;
    autoDetectLabel: string;
    autoDetectHint: string;
    expiryLabel: string;
    needCompressHint: string;
    openOptimizer: string;
  };
  controls: {
    title: string;
    autoOptimize: string;
    autoOptimizeDesc: string;
    quality: string;
    format: string;
    keepOriginal: string;
    resize: string;
    originalSize: string;
    maxWidth: string;
    customExact: string;
    width: string;
    height: string;
    lockRatio: string;
    hostingTitle: string;
    autoDelete: string;
    localOnly: string;
    localOnlyDesc: string;
    stripExif: string;
  };
  queue: {
    title: string;
    addMore: string;
    clearAll: string;
    uploadAll: string;
    uploading: string;
    edit: string;
    remove: string;
    download: string;
    copyLink: string;
    copied: string;
    copyAllLinks: string;
    saved: string;
    ready: string;
    done: string;
    error: string;
    openDashboard: string;
  };
  pillars: {
    universalTitle: string;
    universalDesc: string;
    apkTitle: string;
    apkDesc: string;
    apiTitle: string;
    apiDesc: string;
  };
  dashboard: {
    title: string;
    subtitle: string;
    totalFiles: string;
    activeLinks: string;
    totalStorage: string;
    apkCount: string;
    searchPlaceholder: string;
    all: string;
    images: string;
    apks: string;
    archives: string;
    media: string;
    docs: string;
    local: string;
    sortNewest: string;
    sortLargest: string;
    sortExpiring: string;
    selectedCount: string;
    copySelected: string;
    deleteSelected: string;
    emptyTitle: string;
    emptyDesc: string;
    uploadFirst: string;
    rename: string;
    save: string;
    cancel: string;
    editImage: string;
    deleteNow: string;
    download: string;
    expiresIn: string;
    expired: string;
    permanentBadge: string;
    localBadge: string;
    extendExpiry: string;
    directLink: string;
    openFile: string;
  };
  editor: {
    title: string;
    transform: string;
    rotateLeft: string;
    rotateRight: string;
    flipH: string;
    flipV: string;
    crop: string;
    cropZoom: string;
    adjustments: string;
    brightness: string;
    contrast: string;
    saturation: string;
    grayscale: string;
    reset: string;
    output: string;
    applyQueue: string;
    saveAndHost: string;
    downloadEdited: string;
    estimatedSize: string;
  };
  optimizer: {
    title: string;
    subtitle: string;
    dropHint: string;
    compareTitle: string;
    before: string;
    after: string;
    downloadAll: string;
    hostOnPicurl: string;
    hostAllOnPicurl: string;
    editPhoto: string;
    zeroServerNote: string;
    hostedUrlReady: string;
  };
  api: {
    title: string;
    subtitle: string;
    baseUrlTitle: string;
    baseUrlSubtitle: string;
    loginRequiredTitle: string;
    loginRequiredDesc: string;
    keysTitle: string;
    keysNote: string;
    newKeyPlaceholder: string;
    createKeyBtn: string;
    creatingKey: string;
    noKeysYet: string;
    copyKey: string;
    editKey: string;
    saveChanges: string;
    cancelEdit: string;
    defaultExpiryLabel: string;
    deleteKey: string;
    autoDetectToggle: string;
    playgroundTitle: string;
    playgroundDesc: string;
    selectTestFile: string;
    loadSampleApk: string;
    sendRequest: string;
    sending: string;
    response: string;
    codeExamples: string;
    includeKeyInCode: string;
    endpointsTitle: string;
  };
  ttl: {
    never: string;
    m5: string;
    m15: string;
    h1: string;
    h6: string;
    h24: string;
    d7: string;
    d30: string;
  };
  auth: {
    signInGoogle: string;
    signOut: string;
    signingIn: string;
    synced: string;
    guestHint: string;
  };
}

export const TRANSLATIONS: Record<Language, Translations> = {
  en: {
    nav: {
      upload: 'Upload',
      dashboard: 'Storage',
      optimizer: 'Image Studio',
      api: 'API',
      startUpload: 'Upload Files',
    },
    hero: {
      title: 'Fast universal file & APK hosting with instant CDN links.',
      subtitle:
        'Upload images, Android APKs, ZIP archives, videos, PDFs, or any file with unlimited file size — no login required to upload. Automatically inspects APK package name, version code, SDKs, and SHA-256.',
      dropTitle: 'Drop any file here or tap to browse',
      dropSubtitle: 'Images, APK, ZIP, PDF, MP4, MP3, Docs · Unlimited file size · Ultra-fast batch upload',
      browseFiles: 'Choose Files',
      pasteHint: 'Or paste screenshots from clipboard (Ctrl+V)',
      trySamples: 'Try Sample Images',
      trySampleApk: 'Try Sample APK',
      loadingSamples: 'Loading...',
      autoDetectLabel: 'Auto-Detect Metadata (APK / Archive / Hash)',
      autoDetectHint: 'Extracts APK package name, versionCode, versionName, SDKs & SHA-256',
      expiryLabel: 'Link Expiry',
      needCompressHint: 'Want to compress, resize, crop, or convert photos to WebP before creating a URL?',
      openOptimizer: 'Open Image Studio',
    },
    controls: {
      title: 'Image Optimization & Export',
      autoOptimize: 'Auto-Compress & Strip EXIF',
      autoOptimizeDesc: 'Shrinks file size locally in your browser & removes GPS/camera EXIF',
      quality: 'Compression Quality',
      format: 'Output Format',
      keepOriginal: 'Original',
      resize: 'Resize Dimensions',
      originalSize: 'Keep Original',
      maxWidth: 'Max Width',
      customExact: 'Custom W × H',
      width: 'Width (px)',
      height: 'Height (px)',
      lockRatio: 'Lock aspect ratio',
      hostingTitle: 'Hosted Link Expiry',
      autoDelete: 'Delete hosted file after',
      localOnly: 'Local Only',
      localOnlyDesc: 'Processes 100% on your device without uploading.',
      stripExif: 'EXIF & GPS metadata stripped locally',
    },
    queue: {
      title: 'Upload Queue',
      addMore: 'Add Files',
      clearAll: 'Clear',
      uploadAll: 'Upload & Generate Links',
      uploading: 'Uploading...',
      edit: 'Edit',
      remove: 'Remove',
      download: 'Download',
      copyLink: 'Copy Link',
      copied: 'Copied',
      copyAllLinks: 'Copy All Links',
      saved: 'saved',
      ready: 'Ready',
      done: 'Live',
      error: 'Failed',
      openDashboard: 'Open Storage',
    },
    pillars: {
      universalTitle: 'Universal File & APK CDN',
      universalDesc: 'Host images, Android APKs, ZIP archives, PDFs, audio, and video with unlimited file size and permanent or auto-expiring links.',
      apkTitle: 'Real-Time APK Auto-Detect',
      apkDesc: 'Built-in binary AndroidManifest parser extracts package name, versionName, versionCode, min/target SDK, ABIs, and SHA-256 automatically.',
      apiTitle: 'Persistent Developer API Keys',
      apiDesc: 'Sign in with Google to mint unlimited permanent API keys that never rotate unless you delete them, with a ready-to-use Base URL.',
    },
    dashboard: {
      title: 'Cloud Storage & History',
      subtitle: 'Inspect uploaded files, APK manifests, SHA-256 checksums, embed links, and manage expiration.',
      totalFiles: 'Total Files',
      activeLinks: 'Active Links',
      totalStorage: 'Total Size',
      apkCount: 'APK Packages',
      searchPlaceholder: 'Search by filename, package name, or ext...',
      all: 'All',
      images: 'Images',
      apks: 'APK',
      archives: 'Archives',
      media: 'Media',
      docs: 'Docs',
      local: 'Local',
      sortNewest: 'Newest',
      sortLargest: 'Largest',
      sortExpiring: 'Expiring Soon',
      selectedCount: 'selected',
      copySelected: 'Copy Links',
      deleteSelected: 'Delete Selected',
      emptyTitle: 'No files uploaded yet',
      emptyDesc: 'Upload any image, APK, ZIP, or document to inspect metadata, copy direct download links, and manage storage.',
      uploadFirst: 'Upload First File',
      rename: 'Rename',
      save: 'Save',
      cancel: 'Cancel',
      editImage: 'Edit',
      deleteNow: 'Delete',
      download: 'Download',
      expiresIn: 'Expires in',
      expired: 'Expired',
      permanentBadge: 'Permanent · Never expires',
      localBadge: 'Local only',
      extendExpiry: 'Change expiry',
      directLink: 'Direct URL',
      openFile: 'Open',
    },
    editor: {
      title: 'Image Editor & Converter',
      transform: 'Transform',
      rotateLeft: 'Rotate Left',
      rotateRight: 'Rotate Right',
      flipH: 'Flip H',
      flipV: 'Flip V',
      crop: 'Aspect Crop',
      cropZoom: 'Crop Zoom',
      adjustments: 'Color & Tone',
      brightness: 'Brightness',
      contrast: 'Contrast',
      saturation: 'Saturation',
      grayscale: 'Grayscale',
      reset: 'Reset',
      output: 'Resize & Export',
      applyQueue: 'Apply Changes',
      saveAndHost: 'Save & Create URL',
      downloadEdited: 'Download File',
      estimatedSize: 'Output estimate',
    },
    optimizer: {
      title: 'Image Studio — Compress, Convert & Create URL',
      subtitle: 'Dedicated client-side workspace for compressing, resizing, cropping, and converting photos to WebP/JPEG/PNG — then download locally or generate instant PicURL links in 1 click.',
      dropHint: 'Drop photos here to compress, convert, edit, or create hosted URLs',
      compareTitle: 'Before & After Inspector',
      before: 'Original',
      after: 'Optimized',
      downloadAll: 'Download All',
      hostOnPicurl: 'Create URL',
      hostAllOnPicurl: 'Create URLs for All',
      editPhoto: 'Edit / Crop',
      zeroServerNote: 'Compressed locally in browser · Upload only when you click Create URL',
      hostedUrlReady: 'Direct URL Ready',
    },
    api: {
      title: 'Developer Storage & APK API',
      subtitle: 'Integrate ultra-fast file uploads and automatic APK metadata detection into your app store, website, or backend.',
      baseUrlTitle: 'API Base URL & Endpoints',
      baseUrlSubtitle: 'Copy the Base URL directly — no need to copy full code templates if you build your own requests.',
      loginRequiredTitle: 'Sign in with Google to Manage API Keys',
      loginRequiredDesc: 'Guest uploads work without an account, while persistent API keys require Google Sign-In so your keys stay permanently linked to your account until you delete them.',
      keysTitle: 'Your Persistent API Keys',
      keysNote: 'Create unlimited API keys per account. Keys never change or expire automatically — they remain active forever until you explicitly delete them.',
      newKeyPlaceholder: 'Key name (e.g. Android App Store, Production CDN)',
      createKeyBtn: 'Create API Key',
      creatingKey: 'Creating...',
      noKeysYet: 'No API keys yet. Create your first persistent key above.',
      copyKey: 'Copy Key',
      editKey: 'Edit',
      saveChanges: 'Save Changes',
      cancelEdit: 'Cancel',
      defaultExpiryLabel: 'File Retention',
      deleteKey: 'Delete',
      autoDetectToggle: 'Auto-Detect APK & File Metadata',
      playgroundTitle: 'Live API & APK Auto-Detect Playground',
      playgroundDesc: 'Upload any file or test with a real sample APK to inspect live JSON output (package_name, version_code, version_name, SDKs, SHA-256).',
      selectTestFile: 'Choose Any File / APK',
      loadSampleApk: 'Test Sample APK',
      sendRequest: 'Send Live Upload',
      sending: 'Uploading...',
      response: 'Live JSON Response',
      codeExamples: 'Code Examples (Optional)',
      includeKeyInCode: 'Insert active key',
      endpointsTitle: 'REST API Reference',
    },
    ttl: {
      never: 'Never Expire (Forever)',
      m5: '5 Minutes',
      m15: '15 Minutes',
      h1: '1 Hour',
      h6: '6 Hours',
      h24: '24 Hours',
      d7: '7 Days',
      d30: '30 Days',
    },
    auth: {
      signInGoogle: 'Sign in with Google',
      signOut: 'Sign Out',
      signingIn: 'Signing in...',
      synced: 'Google Sync Active',
      guestHint: 'Sign in with Google for API keys & cloud sync',
    },
  },
  bn: {
    nav: {
      upload: 'আপলোড',
      dashboard: 'স্টোরেজ',
      optimizer: 'ইমেজ স্টুডিও',
      api: 'এপিআই',
      startUpload: 'ফাইল আপলোড',
    },
    hero: {
      title: 'সুপার ফাস্ট ফাইল ও APK স্টোরেজ এবং ইনস্ট্যান্ট ডিরেক্ট লিংক।',
      subtitle:
        'লগইন ছাড়াই ছবি, অ্যান্ড্রয়েড APK, ZIP, PDF, ভিডিও বা আনলিমিটেড সাইজের যেকোনো ফাইল আপলোড করুন। অটো-ডিটেক্ট চালু থাকলে APK-র প্যাকেজ নাম, ভার্সন কোড, SDK ও SHA-256 নিজে থেকেই বের হয়ে আসবে।',
      dropTitle: 'যেকোনো ফাইল ড্র্যাগ অ্যান্ড ড্রপ করুন অথবা বাছাই করুন',
      dropSubtitle: 'ছবি, APK, ZIP, PDF, MP4, MP3, ডকুমেন্ট · আনলিমিটেড ফাইল সাইজ · সুপার ফাস্ট ব্যাচ আপলোড',
      browseFiles: 'ফাইল বাছাই করুন',
      pasteHint: 'অথবা ক্লিপবোর্ড থেকে ছবি পেস্ট করুন (Ctrl+V)',
      trySamples: 'স্যাম্পল ছবি',
      trySampleApk: 'স্যাম্পল APK টেস্ট',
      loadingSamples: 'লোড হচ্ছে...',
      autoDetectLabel: 'অটো-ডিটেক্ট মেটাডেটা (APK / ফাইল ইনফো)',
      autoDetectHint: 'APK প্যাকেজ নাম, ভার্সন কোড, ভার্সন নেম, SDK ও SHA-256 অটো বের করবে',
      expiryLabel: 'লিংকের মেয়াদ',
      needCompressHint: 'ছবি কমপ্রেস, রিসাইজ, ক্রপ বা WebP কনভার্ট করে URL বানাতে চান?',
      openOptimizer: 'ইমেজ স্টুডিও খুলুন',
    },
    controls: {
      title: 'ইমেজ অপটিমাইজেশন ও এক্সপোর্ট',
      autoOptimize: 'অটো-কমপ্রেশন ও EXIF রিমুভ',
      autoOptimizeDesc: 'ব্রাউজারেই ফাইলের সাইজ কমায় ও প্রাইভেসি ডেটা মুছে ফেলে',
      quality: 'কমপ্রেশন কোয়ালিটি',
      format: 'আউটপুট ফরম্যাট',
      keepOriginal: 'অরিজিনাল',
      resize: 'ইমেজ রিসাইজ',
      originalSize: 'আসল সাইজ',
      maxWidth: 'সর্বোচ্চ প্রস্থ',
      customExact: 'কাস্টম সাইজ',
      width: 'প্রস্থ (px)',
      height: 'উচ্চতা (px)',
      lockRatio: 'অনুপাত লক',
      hostingTitle: 'লিংকের মেয়াদ',
      autoDelete: 'কতক্ষণ পর মুছে যাবে',
      localOnly: 'শুধু লোকাল',
      localOnlyDesc: 'সার্ভারে না পাঠিয়ে ডিভাইসেই প্রসেস হবে।',
      stripExif: 'EXIF ও লোকেশন ডেটা ব্রাউজারেই মুছে যায়',
    },
    queue: {
      title: 'আপলোড তালিকা',
      addMore: 'আরও যোগ করুন',
      clearAll: 'মুছুন',
      uploadAll: 'আপলোড ও লিংক তৈরি করুন',
      uploading: 'আপলোড হচ্ছে...',
      edit: 'এডিট',
      remove: 'বাদ দিন',
      download: 'ডাউনলোড',
      copyLink: 'লিংক কপি',
      copied: 'কপি হয়েছে',
      copyAllLinks: 'সব লিংক কপি',
      saved: 'সেভড',
      ready: 'প্রস্তুত',
      done: 'লাইভ',
      error: 'ব্যর্থ',
      openDashboard: 'স্টোরেজে দেখুন',
    },
    pillars: {
      universalTitle: 'সকল ফাইলের আল্ট্রা-ফাস্ট স্টোরেজ',
      universalDesc: 'ছবি, APK, ZIP, PDF, অডিও ও ভিডিও আনলিমিটেড সাইজে স্থায়ী বা নির্দিষ্ট মেয়াদের ডিরেক্ট লিংকে হোস্ট করুন।',
      apkTitle: 'রিয়েল-টাইম APK অটো-ডিটেক্ট',
      apkDesc: 'অ্যাপ স্টোরের জন্য APK আপলোড করলেই প্যাকেজ নাম, ভার্সন কোড, ভার্সন নেম, Min/Target SDK ও SHA-256 স্বয়ংক্রিয়ভাবে পাওয়া যায়।',
      apiTitle: 'স্থায়ী ও আনলিমিটেড API কী',
      apiDesc: 'গুগল লগইন করে একটি অ্যাকাউন্টে যত খুশি API কী বানান — আপনি ডিলিট না করলে কী কখনো বদলাবে না বা মুছবে না।',
    },
    dashboard: {
      title: 'স্টোরেজ ও ফাইল হিস্ট্রি',
      subtitle: 'আপলোড করা সকল ফাইল, APK প্যাকেজ ইনফো, সাইজ, SHA-256 এবং ডিরেক্ট ডাউনলোড লিংক ম্যানেজ করুন।',
      totalFiles: 'মোট ফাইল',
      activeLinks: 'সক্রিয় লিংক',
      totalStorage: 'মোট সাইজ',
      apkCount: 'APK প্যাকেজ',
      searchPlaceholder: 'ফাইলের নাম বা প্যাকেজ নাম খুঁজুন...',
      all: 'সবগুলো',
      images: 'ছবি',
      apks: 'APK',
      archives: 'ZIP/আর্কাইভ',
      media: 'মিডিয়া',
      docs: 'ডকুমেন্ট',
      local: 'লোকাল',
      sortNewest: 'নতুন আগে',
      sortLargest: 'বড় ফাইল',
      sortExpiring: 'শীঘ্রই শেষ',
      selectedCount: 'টি নির্বাচিত',
      copySelected: 'লিংক কপি',
      deleteSelected: 'নির্বাচিত মুছুন',
      emptyTitle: 'এখনো কোনো ফাইল আপলোড করা হয়নি',
      emptyDesc: 'যেকোনো ছবি, APK, ZIP বা ডকুমেন্ট আপলোড করলে এখানে ফাইল সাইজ, প্যাকেজ ইনফো ও ডিরেক্ট লিংক দেখা যাবে।',
      uploadFirst: 'প্রথম ফাইল আপলোড করুন',
      rename: 'নাম পরিবর্তন',
      save: 'সেভ',
      cancel: 'বাতিল',
      editImage: 'এডিট',
      deleteNow: 'ডিলিট',
      download: 'ডাউনলোড',
      expiresIn: 'মেয়াদ বাকি',
      expired: 'মেয়াদ শেষ',
      permanentBadge: 'স্থায়ী · কখনো এক্সপায়ার হবে না',
      localBadge: 'শুধু লোকাল',
      extendExpiry: 'মেয়াদ পরিবর্তন',
      directLink: 'ডিরেক্ট লিংক',
      openFile: 'খুলুন',
    },
    editor: {
      title: 'ইমেজ এডিটর ও কনভার্টার',
      transform: 'ট্রান্সফর্ম',
      rotateLeft: 'বামে ঘোরান',
      rotateRight: 'ডানে ঘোরান',
      flipH: 'ফ্লিপ H',
      flipV: 'ফ্লিপ V',
      crop: 'ক্রপ অনুপাত',
      cropZoom: 'ক্রপ জুম',
      adjustments: 'রঙ ও আলো',
      brightness: 'উজ্জ্বলতা',
      contrast: 'কনট্রাস্ট',
      saturation: 'স্যাচুরেশন',
      grayscale: 'সাদা-কালো',
      reset: 'রিসেট',
      output: 'রিসাইজ ও এক্সপোর্ট',
      applyQueue: 'প্রয়োগ করুন',
      saveAndHost: 'সেভ ও URL তৈরি করুন',
      downloadEdited: 'ফাইল ডাউনলোড',
      estimatedSize: 'আনুমানিক সাইজ',
    },
    optimizer: {
      title: 'ইমেজ স্টুডিও — কমপ্রেস, কনভার্ট ও URL তৈরি',
      subtitle: 'ছবি কমপ্রেস, রিসাইজ, ক্রপ এবং WebP/JPEG/PNG কনভার্ট করার আলাদা জায়গা — এখান থেকেই ডাউনলোড বা ১ ক্লিকে PicURL লিংক তৈরি করুন।',
      dropHint: 'কমপ্রেস, এডিট বা URL বানাতে এখানে একাধিক ছবি ছাড়ুন',
      compareTitle: 'আগে এবং পরের তুলনা',
      before: 'অরিজিনাল',
      after: 'অপটিমাইজড',
      downloadAll: 'সবগুলো ডাউনলোড',
      hostOnPicurl: 'URL তৈরি করুন',
      hostAllOnPicurl: 'সবগুলোর URL তৈরি করুন',
      editPhoto: 'এডিট / ক্রপ',
      zeroServerNote: 'ব্রাউজারেই কমপ্রেস হয় · URL তৈরি ক্লিক করলেই হোস্ট হবে',
      hostedUrlReady: 'ডিরেক্ট URL প্রস্তুত',
    },
    api: {
      title: 'ডেভেলপার স্টোরেজ ও APK API',
      subtitle: 'আপনার অ্যাপ স্টোর, ওয়েবসাইট বা অ্যাপে আল্ট্রা-ফাস্ট ফাইল আপলোড ও APK অটো-ডিটেক্ট API যুক্ত করুন।',
      baseUrlTitle: 'API Base URL ও এন্ডপয়েন্ট',
      baseUrlSubtitle: 'কোনো কোড কপি না করেও সরাসরি এই Base URL কপি করেই আপনার অ্যাপ বা ওয়েবসাইটে API কল করতে পারবেন।',
      loginRequiredTitle: 'API কী তৈরি করতে গুগল দিয়ে লগইন করুন',
      loginRequiredDesc: 'ফাইল আপলোড করতে লগইন লাগবে না, তবে API কী বানাতে ও ম্যানেজ করতে গুগল লগইন প্রয়োজন — যাতে আপনার কীগুলো স্থায়ীভাবে আপনার অ্যাকাউন্টে সেভ থাকে।',
      keysTitle: 'আপনার স্থায়ী API কী সমূহ',
      keysNote: 'একটি অ্যাকাউন্টে যত খুশি API কী বানাতে পারবেন। আপনি ডিলিট না করা পর্যন্ত কোনো API কী কখনো পরিবর্তন বা ডিলিট হবে না।',
      newKeyPlaceholder: 'API কী-এর নাম (যেমন: My App Store, Website CDN)',
      createKeyBtn: 'নতুন API কী বানান',
      creatingKey: 'তৈরি হচ্ছে...',
      noKeysYet: 'এখনো কোনো API কী নেই। উপরে নাম দিয়ে প্রথম API কী তৈরি করুন।',
      copyKey: 'কী কপি',
      editKey: 'এডিট',
      saveChanges: 'সেভ করুন',
      cancelEdit: 'বাতিল',
      defaultExpiryLabel: 'ফাইল থাকার মেয়াদ',
      deleteKey: 'ডিলিট',
      autoDetectToggle: 'APK ও ফাইল অটো-ডিটেক্ট চালু',
      playgroundTitle: 'লাইভ API ও APK অটো-ডিটেক্ট প্লেগ্রাউন্ড',
      playgroundDesc: 'যেকোনো ফাইল বা স্যাম্পল APK আপলোড করে সরাসরি প্যাকেজ নাম, ভার্সন কোড, SDK ও সাইজের লাইভ JSON রেসপন্স দেখুন।',
      selectTestFile: 'যেকোনো ফাইল / APK বাছাই করুন',
      loadSampleApk: 'স্যাম্পল APK টেস্ট',
      sendRequest: 'লাইভ আপলোড পাঠান',
      sending: 'আপলোড হচ্ছে...',
      response: 'লাইভ JSON রেসপন্স',
      codeExamples: 'কোড উদাহরণ (ঐচ্ছিক)',
      includeKeyInCode: 'আসল কী দেখান',
      endpointsTitle: 'REST API ডকুমেন্টেশন',
    },
    ttl: {
      never: 'কখনো এক্সপায়ার হবে না (সারাজীবন)',
      m5: '৫ মিনিট',
      m15: '১৫ মিনিট',
      h1: '১ ঘণ্টা',
      h6: '৬ ঘণ্টা',
      h24: '২৪ ঘণ্টা',
      d7: '৭ দিন',
      d30: '৩০ দিন',
    },
    auth: {
      signInGoogle: 'গুগল দিয়ে লগইন',
      signOut: 'লগআউট',
      signingIn: 'লগইন হচ্ছে...',
      synced: 'গুগল সিঙ্ক চালু',
      guestHint: 'API কী ও ক্লাউড সিঙ্কের জন্য গুগল লগইন করুন',
    },
  },
};
