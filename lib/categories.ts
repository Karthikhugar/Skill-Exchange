import type {
  AccessState,
  Category,
  CategoryTreeNode,
  EnrichedVideo,
  UploaderProfile,
  VideoAccessVia,
  VideoRecord,
  VideoStats,
} from "./types";

export function buildCategoryTree(categories: Category[]): CategoryTreeNode[] {
  const byId = new Map<string, CategoryTreeNode>();
  for (const cat of categories) {
    byId.set(cat.id, { ...cat, children: [] });
  }
  const roots: CategoryTreeNode[] = [];
  for (const node of byId.values()) {
    if (node.parent_id && byId.has(node.parent_id)) {
      byId.get(node.parent_id)!.children.push(node);
    } else if (!node.parent_id) {
      roots.push(node);
    }
  }
  const sortNodes = (list: CategoryTreeNode[]) => {
    list.sort((a, b) => a.name.localeCompare(b.name));
    list.forEach((n) => sortNodes(n.children));
  };
  sortNodes(roots);
  return roots;
}

export function indexCategories(categories: Category[]) {
  const map = new Map<string, Category>();
  categories.forEach((c) => map.set(c.id, c));
  return map;
}

export function getCategoryAncestry(
  categoryId: string,
  categoryMap: Map<string, Category>
): {
  topic: Category | null;
  subject: Category | null;
  root: Category | null;
  chain: Category[];
} {
  const topic = categoryMap.get(categoryId) ?? null;
  if (!topic) return { topic: null, subject: null, root: null, chain: [] };

  const chain: Category[] = [];
  if (topic.ancestors && topic.ancestors.length > 0) {
    for (const aid of topic.ancestors) {
      const node = categoryMap.get(aid);
      if (node) chain.push(node);
    }
    chain.push(topic);
  } else {
    let curr: Category | null = topic;
    const seen = new Set<string>();
    while (curr && !seen.has(curr.id)) {
      seen.add(curr.id);
      chain.unshift(curr);
      curr = curr.parent_id ? (categoryMap.get(curr.parent_id) ?? null) : null;
    }
  }

  const root = chain[0] ?? topic;
  const subject =
    chain.find((c) => c.type === "subject") ??
    (topic.parent_id ? (categoryMap.get(topic.parent_id) ?? null) : null);

  return { topic, subject, root, chain };
}

export function getDescendantTopicIds(
  categoryId: string,
  categories: Category[]
): Set<string> {
  const result = new Set<string>();
  const childrenByParent = new Map<string, Category[]>();
  for (const c of categories) {
    if (c.parent_id) {
      const arr = childrenByParent.get(c.parent_id) ?? [];
      arr.push(c);
      childrenByParent.set(c.parent_id, arr);
    }
  }
  const stack = [categoryId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    result.add(curr);
    const kids = childrenByParent.get(curr) ?? [];
    for (const k of kids) stack.push(k.id);
  }
  return result;
}

export function enrichVideos(params: {
  videos: VideoRecord[];
  categories: Category[];
  stats: VideoStats[];
  uploaders: UploaderProfile[];
  accessRows: { video_id: string; via: VideoAccessVia }[];
  userTopicIds: string[];
  currentUserId?: string;
}): EnrichedVideo[] {
  const {
    videos,
    categories,
    stats,
    uploaders,
    accessRows,
    userTopicIds,
    currentUserId,
  } = params;

  const catMap = indexCategories(categories);
  const statsMap = new Map<string, VideoStats>();
  stats.forEach((s) => statsMap.set(s.video_id, s));

  const uploaderMap = new Map<string, UploaderProfile>();
  uploaders.forEach((u) => uploaderMap.set(u.id, u));

  const accessMap = new Map<string, VideoAccessVia>();
  let trialUsedCount = 0;
  accessRows.forEach((a) => {
    accessMap.set(a.video_id, a.via);
    if (a.via === "trial") trialUsedCount += 1;
  });

  const topicSet = new Set(userTopicIds);

  return videos.map((v) => {
    const { topic, subject, root, chain } = getCategoryAncestry(
      v.category_id,
      catMap
    );
    const stat: VideoStats = statsMap.get(v.id) ?? {
      video_id: v.id,
      avg_rating: 0,
      rating_count: 0,
      credibility_score: 0,
    };
    const via = accessMap.get(v.id) ?? null;
    const isOwner = currentUserId && v.uploader_id === currentUserId;

    const categoryAncestors =
      topic?.ancestors && topic.ancestors.length > 0
        ? topic.ancestors
        : chain.slice(0, -1).map((c) => c.id);

    const matchesTopicHierarchically =
      topicSet.has(v.category_id) ||
      categoryAncestors.some((aid) => topicSet.has(aid)) ||
      userTopicIds.some((tid) => {
        const ut = catMap.get(tid);
        return Boolean(ut?.ancestors?.includes(v.category_id));
      });

    let access_state: AccessState = "locked";
    if (via || isOwner) {
      access_state = "unlocked";
    } else if (matchesTopicHierarchically && trialUsedCount < 2) {
      access_state = "trial_eligible";
    }

    return {
      ...v,
      stats: {
        video_id: v.id,
        avg_rating: Number(stat.avg_rating ?? 0),
        rating_count: Number(stat.rating_count ?? 0),
        credibility_score: Number(stat.credibility_score ?? 0),
      },
      uploader: uploaderMap.get(v.uploader_id) ?? null,
      category: topic,
      subject,
      root,
      access_state,
      access_via: via,
    };
  });
}
