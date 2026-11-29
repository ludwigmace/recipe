SELECT json_build_object(
  'users',
  COALESCE(
    (
      SELECT json_agg(
        json_build_object(
          'id', users.id::text,
          'username', COALESCE(
            NULLIF(users.raw_user_meta_data ->> 'username', ''),
            NULLIF(users.raw_user_meta_data ->> 'name', ''),
            NULLIF(split_part(users.email, '@', 1), ''),
            'cook'
          ),
          'email', COALESCE(users.email, 'legacy-' || users.id::text || '@invalid.local'),
          'createdAt', users.created_at
        )
        ORDER BY users.created_at, users.id
      )
      FROM auth.users AS users
    ),
    '[]'::json
  ),
  'recipes',
  COALESCE(
    (
      SELECT json_agg(
        json_build_object(
          'id', recipes.id::text,
          'createdBy', recipes.created_by::text,
          'title', recipes.title,
          'ingredients', recipes.ingredients,
          'method', recipes.method,
          'sourceUrl', recipes.source_url,
          'badges', COALESCE(recipes.badges, ARRAY[]::text[]),
          'preparationSteps', recipes.preparation_steps,
          'archivedAt', recipes.archived_at,
          'createdAt', recipes.created_at,
          'updatedAt', recipes.updated_at
        )
        ORDER BY recipes.created_at, recipes.id
      )
      FROM public.recipes AS recipes
    ),
    '[]'::json
  ),
  'availableBadges',
  COALESCE(
    (
      SELECT json_agg(DISTINCT badges.badge ORDER BY badges.badge)
      FROM public.households AS households
      CROSS JOIN LATERAL unnest(households.available_badges) AS badges(badge)
    ),
    '[]'::json
  )
);
