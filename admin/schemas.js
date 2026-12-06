/**
 * Femboy Hangout Studio — Section Templates, Presets & Item Factories
 */
(function (global) {
  'use strict';

  function uid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const THEME_PRESETS = [
    {
      id: 'blossom',
      name: 'Cotton Candy',
      desc: 'Rose pink & pastel sky',
      swatches: ['#df4d86', '#4a96f5', '#fff0f6']
    },
    {
      id: 'sakura',
      name: 'Sakura Peach',
      desc: 'Soft coral & warm peach',
      swatches: ['#e45d74', '#f29463', '#fff1f3']
    },
    {
      id: 'sky',
      name: 'Cloud Nine',
      desc: 'Pastel sky & gentle mint',
      swatches: ['#3688e8', '#2ea89b', '#eef6ff']
    },
    {
      id: 'berry',
      name: 'Berry Sorbet',
      desc: 'Raspberry & periwinkle',
      swatches: ['#cf3f7d', '#5c7cfa', '#fdf0f6']
    }
  ];

  const ICON_OPTIONS = [
    { value: 'fab fa-discord', label: 'Discord' },
    { value: 'fas fa-cube', label: 'Minecraft Cube' },
    { value: 'fas fa-gamepad', label: 'Gamepad' },
    { value: 'fas fa-tree', label: 'Tree / SMP' },
    { value: 'fas fa-robot', label: 'Bot / Robot' },
    { value: 'fas fa-life-ring', label: 'Support / Tickets' },
    { value: 'fas fa-mug-hot', label: 'Ko-fi / Coffee' },
    { value: 'fas fa-heart', label: 'Heart' },
    { value: 'fas fa-star', label: 'Star' },
    { value: 'fas fa-book-open', label: 'Rules / Book' },
    { value: 'fas fa-scroll', label: 'Terms / Scroll' },
    { value: 'fas fa-shield-alt', label: 'Shield / Privacy' },
    { value: 'fas fa-clipboard-list', label: 'Application Form' },
    { value: 'fas fa-undo', label: 'Appeal / Undo' },
    { value: 'fas fa-bullhorn', label: 'Announcement' },
    { value: 'fas fa-calendar-alt', label: 'Event / Calendar' },
    { value: 'fas fa-bag-shopping', label: 'Merch / Shop' },
    { value: 'fas fa-users', label: 'Team / Staff' },
    { value: 'fas fa-wrench', label: 'Tool / Wrench' },
    { value: 'fas fa-globe', label: 'Website / Globe' }
  ];

  const SOCIAL_PLATFORMS = [
    { value: 'twitter', label: 'Twitter / X' },
    { value: 'tiktok', label: 'TikTok' },
    { value: 'youtube', label: 'YouTube' },
    { value: 'bluesky', label: 'Bluesky' },
    { value: 'discord', label: 'Discord' },
    { value: 'instagram', label: 'Instagram' },
    { value: 'reddit', label: 'Reddit' },
    { value: 'github', label: 'GitHub' },
    { value: 'twitch', label: 'Twitch' },
    { value: 'kofi', label: 'Ko-fi' },
    { value: 'custom', label: 'Other / Website' }
  ];

  const SECTION_CATALOG = [
    {
      type: 'hero',
      label: 'Hero & Mission',
      icon: 'fas fa-wand-magic-sparkles',
      desc: 'Main banner, headline, mission box, mascot image, and primary CTA buttons.',
      create: () => ({
        id: uid('hero'),
        type: 'hero',
        visible: true,
        navLabel: 'Home',
        headline: 'Welcome to Femboy Hangout',
        subtitle: 'Join a warm, welcoming community to make friends and hang out.',
        missionLabel: 'Our Mission',
        mission: 'A strictly SFW, Femboy, and Queer/LGBTQ+ friendly community.',
        image: 'icon.png',
        showImage: true,
        primaryButton: { label: 'Join Main Discord', url: 'https://discord.gg/femboyhangout', icon: 'fab fa-discord', style: 'discord' },
        secondaryButton: { label: 'Explore Games', url: '#games', icon: 'fas fa-gamepad', style: 'soft' },
        highlights: ['Strictly SFW', 'LGBTQ+ Friendly', 'Always Free']
      })
    },
    {
      type: 'announcements',
      label: 'Announcements & Events',
      icon: 'fas fa-bullhorn',
      desc: 'News posts, pinned updates, and upcoming game nights or events.',
      create: () => ({
        id: uid('announcements'),
        type: 'announcements',
        visible: true,
        navLabel: 'News',
        title: 'Announcements & Events',
        subtitle: 'Latest community news, game nights, and updates.',
        items: [createAnnouncement()]
      })
    },
    {
      type: 'games',
      label: 'Games & Servers',
      icon: 'fas fa-gamepad',
      desc: 'Minecraft, Roblox, or any game server with click-to-copy IPs & modes.',
      create: () => ({
        id: uid('games'),
        type: 'games',
        visible: true,
        navLabel: 'Games',
        title: 'Games & Servers',
        subtitle: 'Play with the community across our servers and experiences.',
        games: [createGame()]
      })
    },
    {
      type: 'community',
      label: 'Discord, Bots & Tools',
      icon: 'fas fa-robot',
      desc: 'Showcase Discord servers, custom bots, ticket support, or community tools.',
      create: () => ({
        id: uid('community'),
        type: 'community',
        visible: true,
        navLabel: 'Community',
        title: 'Discord, Bots & Tools',
        subtitle: 'Everything we build and run for the community.',
        items: [createCommunityItem()]
      })
    },
    {
      type: 'support_shop',
      label: 'Support, Perks & Merch',
      icon: 'fas fa-bag-shopping',
      desc: 'PayNow store & Ko-fi links, cosmetic supporter perks, and merch listings.',
      create: () => ({
        id: uid('support'),
        type: 'support_shop',
        visible: true,
        navLabel: 'Store',
        title: 'Store, Support & Perks',
        subtitle: 'Always free for everyone — optional ways to support the community.',
        description: 'Every contribution helps cover hosting costs and fund future community projects.',
        primaryButton: { label: 'Visit PayNow Store', url: 'https://femboy-mc.paynow.store/', icon: 'fas fa-bag-shopping', style: 'primary' },
        secondaryButton: { label: 'Support on Ko-fi', url: 'https://ko-fi.com/femboyhangout', icon: 'fas fa-mug-hot', style: 'kofi' },
        perks: [createPerk()],
        merch: []
      })
    },
    {
      type: 'staff',
      label: 'Staff Directory',
      icon: 'fas fa-users',
      desc: 'Filterable team cards with avatars, pronouns, roles, and bios.',
      create: () => ({
        id: uid('staff'),
        type: 'staff',
        visible: true,
        navLabel: 'Staff',
        title: 'Meet the Team',
        subtitle: 'The volunteers keeping Femboy Hangout safe and cozy.',
        members: [createStaffMember()]
      })
    },
    {
      type: 'rules_legal',
      label: 'Rules & Policies',
      icon: 'fas fa-book-open',
      desc: 'Links to Discord rules, Minecraft rules, Terms of Service, and Privacy.',
      create: () => ({
        id: uid('rules'),
        type: 'rules_legal',
        visible: true,
        navLabel: 'Rules',
        title: 'Rules & Policies',
        subtitle: 'Clear guidelines so everyone has a great time.',
        cards: [createRuleCard()]
      })
    },
    {
      type: 'applications',
      label: 'Applications & Forms',
      icon: 'fas fa-clipboard-list',
      desc: 'Staff applications, builder apps, unban appeals, or open/closed forms.',
      create: () => ({
        id: uid('applications'),
        type: 'applications',
        visible: true,
        navLabel: 'Apps',
        title: 'Applications & Appeals',
        subtitle: 'Want to help out or submit a request?',
        forms: [createAppForm()]
      })
    },
    {
      type: 'socials',
      label: 'Social Links',
      icon: 'fas fa-share-nodes',
      desc: 'Branded cards for Twitter/X, TikTok, YouTube, Bluesky, Instagram, and more.',
      create: () => ({
        id: uid('socials'),
        type: 'socials',
        visible: true,
        navLabel: 'Socials',
        title: 'Follow Our Socials',
        subtitle: 'Find us across all our platforms.',
        links: [createSocialLink()]
      })
    },
    {
      type: 'custom',
      label: 'Custom Content Block',
      icon: 'fas fa-align-left',
      desc: 'Flexible Markdown section with tables, lists, links, and CTA buttons.',
      create: () => ({
        id: uid('custom'),
        type: 'custom',
        visible: true,
        navLabel: 'Info',
        title: 'New Section',
        subtitle: 'Write anything you want using Markdown.',
        layout: 'centered',
        markdown: 'Share details about a new project, event, FAQ, or partnership here.\n\n- Supports **bold**, *italic*, and [links](https://discord.gg/femboyhangout)\n- Supports bullet lists and tables',
        buttons: [{ label: 'Learn More', url: 'https://discord.gg/femboyhangout', style: 'primary' }]
      })
    }
  ];

  function createAnnouncement() {
    return {
      id: uid('ann'),
      kind: 'announcement',
      pinned: false,
      tag: 'Update',
      date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      title: 'New Community Update',
      summary: 'Share details about an event, server update, or announcement.',
      linkLabel: 'View on Discord',
      linkUrl: 'https://discord.gg/femboyhangout'
    };
  }

  function createGame() {
    return {
      id: uid('game'),
      name: 'New Game Server',
      platform: 'custom',
      status: 'online',
      statusLabel: 'Online',
      description: 'Describe what players can do on this server or experience.',
      bannerImage: '',
      addresses: [],
      modes: [createMode()],
      links: [createGameLink()]
    };
  }

  function createAddress() {
    return { label: 'Server IP', address: 'play.example.net', port: '', version: '' };
  }

  function createMode() {
    return { name: 'Main Mode', description: 'Describe this gamemode or world.', icon: 'fas fa-gamepad' };
  }

  function createGameLink() {
    return { label: 'Play / Join', url: 'https://discord.gg/femboyhangout', style: 'primary' };
  }

  function createCommunityItem() {
    return {
      id: uid('comm'),
      category: 'bot',
      badge: 'New',
      icon: 'fas fa-robot',
      name: 'Community Project',
      description: 'Describe this Discord server, bot, or community tool.',
      ctaLabel: 'Check It Out',
      url: 'https://discord.gg/femboyhangout'
    };
  }

  function createPerk() {
    return {
      id: uid('perk'),
      name: 'Supporter Perk',
      price: '$5 / mo',
      badge: 'Cosmetic',
      description: 'Optional cosmetic thank-you perks for supporters.',
      features: ['Supporter role in Discord', 'Helps keep servers online'],
      ctaLabel: 'Support on Ko-fi',
      url: 'https://ko-fi.com/femboyhangout'
    };
  }

  function createMerch() {
    return {
      id: uid('merch'),
      name: 'New Merch Item',
      price: '$25',
      status: 'available',
      image: '',
      description: 'Describe the item, sizing, or where proceeds go.',
      ctaLabel: 'View Item',
      url: 'https://ko-fi.com/femboyhangout'
    };
  }

  function createStaffMember() {
    return {
      id: uid('staff'),
      name: 'Staff Member',
      role: 'Moderator',
      group: 'Moderation',
      pronouns: 'they/them',
      bio: 'Short friendly bio about what they do in the community.',
      avatar: '',
      linkLabel: '',
      linkUrl: ''
    };
  }

  function createRuleCard() {
    return {
      id: uid('rule'),
      title: 'New Policy / Rules',
      description: 'Short overview of what this rules page covers.',
      icon: 'fas fa-book-open',
      status: 'live',
      buttonLabel: 'Read Rules',
      url: 'rules.html',
      external: false
    };
  }

  function createAppForm() {
    return {
      id: uid('app'),
      title: 'New Application',
      description: 'Explain who should apply and how applications are reviewed.',
      icon: 'fas fa-clipboard-list',
      status: 'open',
      note: 'Reviewed by staff',
      buttonLabel: 'Open Form',
      url: 'https://discord.gg/femboyhangout'
    };
  }

  function createSocialLink() {
    return {
      id: uid('soc'),
      platform: 'instagram',
      label: 'Instagram',
      handle: '@femboyhangout',
      url: 'https://instagram.com/'
    };
  }

  function createCustomButton() {
    return { label: 'Button Text', url: 'https://discord.gg/femboyhangout', style: 'primary' };
  }

  function createLegalSection(nextNumber) {
    return {
      id: uid('sec'),
      heading: `${nextNumber}. New Section`,
      body: 'Write section text here using **Markdown**.\n\n- Supports bullet lists\n- Supports [links](https://discord.gg/femboyhangout)'
    };
  }

  function getSectionMeta(type) {
    return SECTION_CATALOG.find((s) => s.type === type) || {
      type,
      label: type,
      icon: 'fas fa-layer-group',
      desc: ''
    };
  }

  global.FHSchemas = {
    uid,
    THEME_PRESETS,
    ICON_OPTIONS,
    SOCIAL_PLATFORMS,
    SECTION_CATALOG,
    getSectionMeta,
    createAnnouncement,
    createGame,
    createAddress,
    createMode,
    createGameLink,
    createCommunityItem,
    createPerk,
    createMerch,
    createStaffMember,
    createRuleCard,
    createAppForm,
    createSocialLink,
    createCustomButton,
    createLegalSection
  };
})(window);
