-- ============================================================================
-- SkillExchange — Seed Data (Categories, Demo Users, 15 Approved Videos, Ratings)
-- Idempotent: safe to re-run
-- ============================================================================

-- ============================================================================
-- 1. CATEGORY TREE
-- Roots: CBSE, ICSE, State (board) & 10th, 11th, 12th, Arts, Commerce,
--        Science, B.A, B.Com, M.Com, Law, Engineering (level)
-- Each root has 2-3 subjects; each subject has 2-3 topics.
-- ============================================================================

WITH root_defs(name, type, slug) AS (
  VALUES
    ('CBSE',        'board'::public.category_type, 'cbse'),
    ('ICSE',        'board'::public.category_type, 'icse'),
    ('State',       'board'::public.category_type, 'state'),
    ('10th',        'level'::public.category_type, '10th'),
    ('11th',        'level'::public.category_type, '11th'),
    ('12th',        'level'::public.category_type, '12th'),
    ('Arts',        'level'::public.category_type, 'arts'),
    ('Commerce',    'level'::public.category_type, 'commerce'),
    ('Science',     'level'::public.category_type, 'science'),
    ('B.A',         'level'::public.category_type, 'ba'),
    ('B.Com',       'level'::public.category_type, 'bcom'),
    ('M.Com',       'level'::public.category_type, 'mcom'),
    ('Law',         'level'::public.category_type, 'law'),
    ('Engineering', 'level'::public.category_type, 'engineering')
)
INSERT INTO public.categories (parent_id, name, type, slug)
SELECT NULL, name, type, slug FROM root_defs
ON CONFLICT (slug) DO NOTHING;

-- Subjects (2-3 per board/level)
WITH subject_defs(parent_slug, name, slug) AS (
  VALUES
    -- CBSE
    ('cbse', 'NCERT Mathematics', 'cbse-maths'),
    ('cbse', 'NCERT Science',     'cbse-science'),
    ('cbse', 'Social Studies',    'cbse-social'),
    -- ICSE
    ('icse', 'English Literature',    'icse-english'),
    ('icse', 'Computer Applications', 'icse-comp-app'),
    -- State
    ('state', 'Regional Mathematics', 'state-maths'),
    ('state', 'General Science',      'state-science'),
    -- 10th
    ('10th', 'Algebra & Geometry', '10th-algebra-geometry'),
    ('10th', 'Physics Foundations', '10th-physics'),
    ('10th', 'Grammar & Composition', '10th-grammar'),
    -- 11th
    ('11th', 'Calculus & Sets',    '11th-calculus-sets'),
    ('11th', 'Organic Chemistry',  '11th-organic-chem'),
    -- 12th
    ('12th', 'Electromagnetism',      '12th-electromagnetism'),
    ('12th', 'Integral Calculus',     '12th-integral-calculus'),
    ('12th', 'Macroeconomics',        '12th-macroeconomics'),
    -- Arts
    ('arts', 'Modern History',    'arts-history'),
    ('arts', 'Political Science', 'arts-polsci'),
    -- Commerce
    ('commerce', 'Financial Accounting', 'commerce-accounting'),
    ('commerce', 'Business Studies',     'commerce-business'),
    -- Science
    ('science', 'Cell Biology',      'science-biology'),
    ('science', 'Thermodynamics',    'science-thermo'),
    -- B.A
    ('ba', 'Microeconomic Theory', 'ba-microecon'),
    ('ba', 'Cognitive Psychology', 'ba-psychology'),
    -- B.Com
    ('bcom', 'Corporate Accounting', 'bcom-corp-accounting'),
    ('bcom', 'Income Tax Law',       'bcom-tax-law'),
    -- M.Com
    ('mcom', 'Financial Management', 'mcom-fin-mgmt'),
    ('mcom', 'Research Methodology', 'mcom-research'),
    -- Law
    ('law', 'Constitutional Law', 'law-constitutional'),
    ('law', 'Contract Law',       'law-contract'),
    ('law', 'Criminal Procedure', 'law-criminal'),
    -- Engineering
    ('engineering', 'Data Structures & Algorithms', 'eng-dsa'),
    ('engineering', 'Operating Systems',            'eng-os'),
    ('engineering', 'Database Systems',             'eng-dbms')
)
INSERT INTO public.categories (parent_id, name, type, slug)
SELECT p.id, s.name, 'subject'::public.category_type, s.slug
FROM subject_defs s
JOIN public.categories p ON p.slug = s.parent_slug
ON CONFLICT (slug) DO NOTHING;

-- Topics (2-3 per subject)
WITH topic_defs(parent_slug, name, slug) AS (
  VALUES
    -- CBSE
    ('cbse-maths',   'Quadratic Equations',         'cbse-maths-quadratic'),
    ('cbse-maths',   'Trigonometric Identities',    'cbse-maths-trig'),
    ('cbse-science', 'Chemical Reactions',          'cbse-sci-reactions'),
    ('cbse-science', 'Light Reflection & Refraction','cbse-sci-light'),
    ('cbse-social',  'Indian Freedom Movement',     'cbse-soc-freedom'),
    ('cbse-social',  'Democratic Institutions',     'cbse-soc-democracy'),
    -- ICSE
    ('icse-english',  'Shakespearean Drama',        'icse-eng-shakespeare'),
    ('icse-english',  'Essay Writing Mastery',      'icse-eng-essay'),
    ('icse-comp-app', 'Java OOP Basics',            'icse-comp-java-oop'),
    ('icse-comp-app', 'Arrays & String Handling',   'icse-comp-arrays'),
    -- State
    ('state-maths',   'Arithmetic Progressions',    'state-maths-ap'),
    ('state-maths',   'Coordinate Geometry',        'state-maths-coord'),
    ('state-science', 'Acids, Bases & Salts',       'state-sci-acids'),
    ('state-science', 'Electricity & Circuits',     'state-sci-circuits'),
    -- 10th
    ('10th-algebra-geometry', 'Linear Equations in 2 Variables', '10th-alg-linear'),
    ('10th-algebra-geometry', 'Circle Theorems',                 '10th-geom-circles'),
    ('10th-physics',          'Laws of Motion',                  '10th-phy-motion'),
    ('10th-physics',          'Work, Energy & Power',            '10th-phy-energy'),
    ('10th-grammar',          'Active & Passive Voice',          '10th-gram-voice'),
    ('10th-grammar',          'Reported Speech',                 '10th-gram-speech'),
    -- 11th
    ('11th-calculus-sets', 'Limits & Derivatives',       '11th-calc-limits'),
    ('11th-calculus-sets', 'Sets & Relations',           '11th-calc-sets'),
    ('11th-organic-chem',  'Hydrocarbons & Isomerism',   '11th-org-hydrocarbons'),
    ('11th-organic-chem',  'Reaction Mechanisms',        '11th-org-mechanisms'),
    -- 12th
    ('12th-electromagnetism', 'Gauss Law & Electrostatics', '12th-em-gauss'),
    ('12th-electromagnetism', 'Electromagnetic Induction',  '12th-em-induction'),
    ('12th-integral-calculus','Integration by Parts',       '12th-int-parts'),
    ('12th-integral-calculus','Definite Integrals',         '12th-int-definite'),
    ('12th-macroeconomics',   'National Income & GDP',      '12th-macro-gdp'),
    ('12th-macroeconomics',   'Monetary Policy & RBI',      '12th-macro-monetary'),
    -- Arts
    ('arts-history', 'World War II Geopolitics',    'arts-hist-ww2'),
    ('arts-history', 'Renaissance & Reformation',   'arts-hist-renaissance'),
    ('arts-polsci',  'Federalism & Governance',     'arts-pol-federalism'),
    ('arts-polsci',  'International Relations',     'arts-pol-ir'),
    -- Commerce
    ('commerce-accounting', 'Balance Sheet & Trial Balance', 'comm-acc-balance'),
    ('commerce-accounting', 'Depreciation Methods',          'comm-acc-depreciation'),
    ('commerce-business',   'Marketing Mix (4Ps)',           'comm-bus-marketing'),
    ('commerce-business',   'Principles of Management',      'comm-bus-mgmt'),
    -- Science
    ('science-biology', 'DNA Replication & Transcription', 'sci-bio-dna'),
    ('science-biology', 'Mitosis & Meiosis',               'sci-bio-mitosis'),
    ('science-thermo',  'Laws of Thermodynamics',          'sci-thermo-laws'),
    ('science-thermo',  'Entropy & Carnot Cycle',          'sci-thermo-entropy'),
    -- B.A
    ('ba-microecon',  'Supply, Demand & Elasticity', 'ba-micro-elasticity'),
    ('ba-microecon',  'Game Theory Basics',          'ba-micro-game-theory'),
    ('ba-psychology', 'Memory & Learning Models',    'ba-psych-memory'),
    ('ba-psychology', 'Cognitive Biases',            'ba-psych-biases'),
    -- B.Com
    ('bcom-corp-accounting', 'Amalgamation & Mergers',  'bcom-corp-mergers'),
    ('bcom-corp-accounting', 'Cash Flow Statements',    'bcom-corp-cashflow'),
    ('bcom-tax-law',         'GST Input Tax Credit',    'bcom-tax-gst'),
    ('bcom-tax-law',         'Capital Gains Taxation',  'bcom-tax-capgains'),
    -- M.Com
    ('mcom-fin-mgmt', 'DCF Valuation & NPV',        'mcom-fin-dcf'),
    ('mcom-fin-mgmt', 'Portfolio Risk & CAPM',      'mcom-fin-capm'),
    ('mcom-research', 'Hypothesis Testing & ANOVA', 'mcom-res-hypothesis'),
    ('mcom-research', 'Regression Analysis',        'mcom-res-regression'),
    -- Law
    ('law-constitutional', 'Fundamental Rights (Art. 12-35)', 'law-const-rights'),
    ('law-constitutional', 'Judicial Review & Basic Structure','law-const-review'),
    ('law-contract',       'Offer, Acceptance & Consideration','law-cont-offer'),
    ('law-contract',       'Breach & Remedies',                'law-cont-breach'),
    ('law-criminal',       'FIR, Bail & Arrest Rights',        'law-crim-bail'),
    ('law-criminal',       'Burden of Proof & Evidence',       'law-crim-evidence'),
    -- Engineering
    ('eng-dsa',  'Dynamic Programming Patterns', 'eng-dsa-dp'),
    ('eng-dsa',  'Graphs: BFS, DFS & Dijkstra',  'eng-dsa-graphs'),
    ('eng-dsa',  'Trees & Heaps',                'eng-dsa-trees'),
    ('eng-os',   'CPU Scheduling & Deadlocks',   'eng-os-scheduling'),
    ('eng-os',   'Virtual Memory & Paging',      'eng-os-memory'),
    ('eng-dbms', 'SQL Joins & Indexing',         'eng-dbms-indexing'),
    ('eng-dbms', 'ACID & Normalization (1NF-BCNF)','eng-dbms-acid')
)
INSERT INTO public.categories (parent_id, name, type, slug)
SELECT p.id, t.name, 'topic'::public.category_type, t.slug
FROM topic_defs t
JOIN public.categories p ON p.slug = t.parent_slug
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- 2. DEMO USERS (3 Contributors + 3 Learners for Realistic Seed Data)
-- ============================================================================

INSERT INTO auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change
)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated',
    'ananya.sharma@skillexchange.demo',
    crypt('DemoPass123!', gen_salt('bf')),
    NOW() - INTERVAL '180 days',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Ananya Sharma"}'::jsonb,
    NOW() - INTERVAL '180 days', NOW(), '', '', '', ''
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated',
    'rohan.kulkarni@skillexchange.demo',
    crypt('DemoPass123!', gen_salt('bf')),
    NOW() - INTERVAL '160 days',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Rohan Kulkarni"}'::jsonb,
    NOW() - INTERVAL '160 days', NOW(), '', '', '', ''
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated',
    'meera.nair@skillexchange.demo',
    crypt('DemoPass123!', gen_salt('bf')),
    NOW() - INTERVAL '140 days',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Dr. Meera Nair"}'::jsonb,
    NOW() - INTERVAL '140 days', NOW(), '', '', '', ''
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated',
    'vikram.rao@skillexchange.demo',
    crypt('DemoPass123!', gen_salt('bf')),
    NOW() - INTERVAL '120 days',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Vikram Rao"}'::jsonb,
    NOW() - INTERVAL '120 days', NOW(), '', '', '', ''
  ),
  (
    '11111111-1111-4111-8111-111111111105',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated',
    'priya.desai@skillexchange.demo',
    crypt('DemoPass123!', gen_salt('bf')),
    NOW() - INTERVAL '100 days',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Priya Desai"}'::jsonb,
    NOW() - INTERVAL '100 days', NOW(), '', '', '', ''
  ),
  (
    '11111111-1111-4111-8111-111111111106',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated',
    'arjun.patel@skillexchange.demo',
    crypt('DemoPass123!', gen_salt('bf')),
    NOW() - INTERVAL '80 days',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Arjun Patel"}'::jsonb,
    NOW() - INTERVAL '80 days', NOW(), '', '', '', ''
  )
ON CONFLICT (id) DO NOTHING;

-- Update demo contributor profiles
INSERT INTO public.profiles (id, full_name, role, education_level, language_pref, onboarded)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'Ananya Sharma',   'contributor', 'Engineering', 'English', TRUE),
  ('11111111-1111-4111-8111-111111111102', 'Rohan Kulkarni',  'contributor', 'CBSE',        'Kannada', TRUE),
  ('11111111-1111-4111-8111-111111111103', 'Dr. Meera Nair',  'contributor', 'Law',         'Hindi',   TRUE),
  ('11111111-1111-4111-8111-111111111104', 'Vikram Rao',      'learner',     '12th',        'English', TRUE),
  ('11111111-1111-4111-8111-111111111105', 'Priya Desai',     'learner',     'B.Com',       'Hindi',   TRUE),
  ('11111111-1111-4111-8111-111111111106', 'Arjun Patel',     'learner',     'Engineering', 'Kannada', TRUE)
ON CONFLICT (id) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  role = EXCLUDED.role,
  education_level = EXCLUDED.education_level,
  language_pref = EXCLUDED.language_pref,
  onboarded = EXCLUDED.onboarded;

-- ============================================================================
-- 3. 15 APPROVED DEMO VIDEOS (English / Hindi / Kannada)
-- ============================================================================

WITH video_defs(id, uploader_id, topic_slug, title, description, language, storage_path, thumbnail_url, duration_sec, days_ago) AS (
  VALUES
    (
      '22222222-2222-4222-8222-222222222201'::uuid,
      '11111111-1111-4111-8111-111111111101'::uuid,
      'eng-dsa-dp',
      'Dynamic Programming Made Intuitive: Memoization to Tabulation',
      'Master state transitions, overlapping subproblems, and space optimization across classic DP problems including Knapsack, LCS, and Grid Paths.',
      'English',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      '/thumbnails/demo-01.svg',
      845, 14
    ),
    (
      '22222222-2222-4222-8222-222222222202'::uuid,
      '11111111-1111-4111-8111-111111111101'::uuid,
      'eng-dsa-graphs',
      'Shortest Paths Visualized: BFS, DFS & Dijkstra Algorithm',
      'Step-by-step walkthrough of graph traversals, priority queue optimization, and real interview patterns with clean complexity analysis.',
      'English',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
      '/thumbnails/demo-02.svg',
      712, 22
    ),
    (
      '22222222-2222-4222-8222-222222222203'::uuid,
      '11111111-1111-4111-8111-111111111102'::uuid,
      'cbse-maths-quadratic',
      'Quadratic Equations Complete Revision & Discriminant Tricks',
      'Solve CBSE board quadratic equations rapidly using factoring, completing the square, and nature-of-roots shortcuts with solved exam problems.',
      'Hindi',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
      '/thumbnails/demo-03.svg',
      610, 9
    ),
    (
      '22222222-2222-4222-8222-222222222204'::uuid,
      '11111111-1111-4111-8111-111111111102'::uuid,
      'cbse-sci-light',
      'Light Reflection & Refraction: Ray Diagrams Without Memorizing',
      'Intuitive sign conventions, mirror and lens formulas, and quick ray-diagram rules explained in clear Kannada for board exam mastery.',
      'Kannada',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
      '/thumbnails/demo-04.svg',
      540, 18
    ),
    (
      '22222222-2222-4222-8222-222222222205'::uuid,
      '11111111-1111-4111-8111-111111111103'::uuid,
      'law-const-rights',
      'Fundamental Rights (Articles 12–35) with Landmark Cases',
      'Breakdown of Equality, Freedom, and Constitutional Remedies with Kesavananda Bharati, Maneka Gandhi, and Puttaswamy case summaries.',
      'English',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
      '/thumbnails/demo-05.svg',
      920, 5
    ),
    (
      '22222222-2222-4222-8222-222222222206'::uuid,
      '11111111-1111-4111-8111-111111111103'::uuid,
      'bcom-tax-gst',
      'GST Input Tax Credit (ITC) Rules & Practical Computation',
      'Learn CGST, SGST, and IGST set-off order, blocked credits under Section 17(5), and practical numerical illustrations in Hindi.',
      'Hindi',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
      '/thumbnails/demo-06.svg',
      685, 31
    ),
    (
      '22222222-2222-4222-8222-222222222207'::uuid,
      '11111111-1111-4111-8111-111111111101'::uuid,
      'eng-dbms-indexing',
      'B+ Trees, Composite Indexes & EXPLAIN Query Tuning',
      'Understand how PostgreSQL and MySQL execute index scans vs sequential scans, leftmost prefix rule, and covering indexes.',
      'English',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4',
      '/thumbnails/demo-07.svg',
      790, 12
    ),
    (
      '22222222-2222-4222-8222-222222222208'::uuid,
      '11111111-1111-4111-8111-111111111102'::uuid,
      '12th-em-gauss',
      'Gauss Law & Electric Flux: Spherical & Cylindrical Symmetry',
      'Visual approach to Gaussian surfaces, flux calculation, and board numerical problems explained step-by-step in Kannada.',
      'Kannada',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
      '/thumbnails/demo-08.svg',
      660, 27
    ),
    (
      '22222222-2222-4222-8222-222222222209'::uuid,
      '11111111-1111-4111-8111-111111111103'::uuid,
      'comm-acc-balance',
      'Trial Balance to Final Balance Sheet in 15 Minutes',
      'Clear walkthrough of trading account, profit & loss adjustments, closing stock, and accrued expenses for Commerce learners.',
      'Hindi',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4',
      '/thumbnails/demo-09.svg',
      880, 41
    ),
    (
      '22222222-2222-4222-8222-222222222210'::uuid,
      '11111111-1111-4111-8111-111111111101'::uuid,
      'icse-comp-java-oop',
      'Java Classes, Constructors & Encapsulation for ICSE',
      'Hands-on coding session covering constructors, method overloading, access specifiers, and common ICSE Section B programs.',
      'English',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
      '/thumbnails/demo-10.svg',
      595, 7
    ),
    (
      '22222222-2222-4222-8222-222222222211'::uuid,
      '11111111-1111-4111-8111-111111111102'::uuid,
      'state-sci-circuits',
      'Ohm Law, Series-Parallel Resistors & Power Calculations',
      'Solve any resistor network quickly with practical everyday analogies and State Board model paper problems in Kannada.',
      'Kannada',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      '/thumbnails/demo-11.svg',
      515, 19
    ),
    (
      '22222222-2222-4222-8222-222222222212'::uuid,
      '11111111-1111-4111-8111-111111111103'::uuid,
      'mcom-fin-dcf',
      'Discounted Cash Flow (DCF) Valuation & NPV Modeling',
      'Build a clean 5-year free cash flow forecast, compute WACC, terminal value, and interpret NPV vs IRR for M.Com finance.',
      'English',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
      '/thumbnails/demo-12.svg',
      950, 3
    ),
    (
      '22222222-2222-4222-8222-222222222213'::uuid,
      '11111111-1111-4111-8111-111111111102'::uuid,
      '10th-phy-motion',
      'Newton Three Laws of Motion & Free Body Diagrams',
      'Understand inertia, tension, friction, and elevator problems with crystal-clear free body diagrams in Hindi.',
      'Hindi',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
      '/thumbnails/demo-13.svg',
      630, 52
    ),
    (
      '22222222-2222-4222-8222-222222222214'::uuid,
      '11111111-1111-4111-8111-111111111103'::uuid,
      'ba-micro-elasticity',
      'Price Elasticity of Demand, Revenue Curves & Policy Impact',
      'Connect arc vs point elasticity to firm pricing decisions, tax incidence, and real Indian market case studies.',
      'English',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
      '/thumbnails/demo-14.svg',
      575, 2
    ),
    (
      '22222222-2222-4222-8222-222222222215'::uuid,
      '11111111-1111-4111-8111-111111111101'::uuid,
      'sci-bio-dna',
      'DNA Replication Fork: Enzymes, Leading & Lagging Strands',
      'Clear animated-style explanation of Helicase, DNA Polymerase III, Okazaki fragments, and proofreading in Kannada.',
      'Kannada',
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
      '/thumbnails/demo-15.svg',
      605, 1
    )
)
INSERT INTO public.videos (
  id, uploader_id, category_id, title, description, language, storage_path, thumbnail_url, duration_sec, status, created_at
)
SELECT
  vd.id,
  vd.uploader_id,
  c.id,
  vd.title,
  vd.description,
  vd.language,
  vd.storage_path,
  vd.thumbnail_url,
  vd.duration_sec,
  'approved'::public.video_status,
  NOW() - (vd.days_ago || ' days')::INTERVAL
FROM video_defs vd
JOIN public.categories c ON c.slug = vd.topic_slug
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 4. DEMO RATINGS (Mix of recent <90d weighted 2x and older >90d weighted 1x)
-- Videos 14 & 15 intentionally have <3 ratings so credibility_score = 0 ("New")
-- ============================================================================

WITH rating_defs(user_id, video_id, rating, days_ago) AS (
  VALUES
    -- Video 1 (High credibility ~92)
    ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222201', 5, 5),
    ('11111111-1111-4111-8111-111111111103', '22222222-2222-4222-8222-222222222201', 5, 12),
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222201', 5, 20),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222201', 4, 110),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222201', 5, 2),

    -- Video 2 (Strong ~85)
    ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222202', 5, 8),
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222202', 4, 15),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222202', 5, 30),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222202', 4, 120),

    -- Video 3 (Strong ~84)
    ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222203', 5, 4),
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222203', 4, 10),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222203', 5, 19),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222203', 4, 40),

    -- Video 4 (Good ~79)
    ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222204', 4, 6),
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222204', 5, 21),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222204', 4, 105),

    -- Video 5 (Top ~93)
    ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222205', 5, 3),
    ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222205', 5, 9),
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222205', 5, 14),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222205', 5, 25),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222205', 4, 60),

    -- Video 6 (Moderate ~72)
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222206', 4, 11),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222206', 4, 24),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222206', 3, 130),

    -- Video 7 (High ~90)
    ('11111111-1111-4111-8111-111111111102', '22222222-2222-4222-8222-222222222207', 5, 7),
    ('11111111-1111-4111-8111-111111111103', '22222222-2222-4222-8222-222222222207', 5, 16),
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222207', 4, 28),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222207', 5, 1),

    -- Video 8 (Good ~76)
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222208', 4, 13),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222208', 4, 29),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222208', 5, 45),

    -- Video 9 (Mid ~61)
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222209', 3, 18),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222209', 4, 33),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222209', 3, 115),

    -- Video 10 (High ~87)
    ('11111111-1111-4111-8111-111111111103', '22222222-2222-4222-8222-222222222210', 5, 4),
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222210', 5, 9),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222210', 4, 22),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222210', 5, 31),

    -- Video 11 (Good ~78)
    ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222211', 4, 10),
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222211', 5, 17),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222211', 4, 26),

    -- Video 12 (High ~89)
    ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222212', 5, 2),
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222212', 5, 5),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222212', 5, 11),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222212', 4, 14),

    -- Video 13 (Mid ~67)
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222213', 4, 20),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222213', 3, 44),
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222213', 4, 100),

    -- Video 14 (<3 ratings -> credibility_score = 0)
    ('11111111-1111-4111-8111-111111111104', '22222222-2222-4222-8222-222222222214', 5, 1),
    ('11111111-1111-4111-8111-111111111105', '22222222-2222-4222-8222-222222222214', 4, 2),

    -- Video 15 (<3 ratings -> credibility_score = 0)
    ('11111111-1111-4111-8111-111111111106', '22222222-2222-4222-8222-222222222215', 5, 1)
)
INSERT INTO public.video_ratings (user_id, video_id, rating, created_at)
SELECT
  rd.user_id::uuid,
  rd.video_id::uuid,
  rd.rating::smallint,
  NOW() - (rd.days_ago || ' days')::INTERVAL
FROM rating_defs rd
ON CONFLICT (user_id, video_id) DO NOTHING;
