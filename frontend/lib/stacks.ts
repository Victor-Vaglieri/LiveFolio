// Known repository stacks used as primary metadata before falling back to the GitHub Languages API.
export const REPO_STACKS: Record<string, string[]> = {
  "Victor-Vaglieri/LiveFolio": ["Java 21", "Spring Boot", "Redis Streams", "PostgreSQL", "Next.js"],
  "Victor-Vaglieri/NFSe-Plat": ["Python", "FastAPI", "Java 21", "Spring Boot", "PostgreSQL"],
  "Victor-Vaglieri/PNCP-Data-Pipeline": ["Python", "PySpark", "Delta Lake", "Airflow", "PostgreSQL"],
  "Victor-Vaglieri/DataOps-Hub": ["FastAPI", "PostgreSQL", "Pandas", "Pandera", "Next.js"],
  "Victor-Vaglieri/AI-DE-S": ["Python", "Playwright", "asyncio", "Gemini", "Pydantic"],
  "Victor-Vaglieri/kube-backlab": ["Kubernetes", "Helm", "Docker", "Prometheus", "Grafana"],
  "Victor-Vaglieri/AppControle": ["React Native", "TypeScript", "Prisma", "Node.js"],
  "Victor-Vaglieri/Victor-Vaglieri": ["Markdown", "GitHub Profile"],
};

export function getRepoStack(repoName: string): string[] {
  return REPO_STACKS[repoName] || [];
}
