import { useQuery } from "@tanstack/react-query";
import { getExperimentStatus } from "../api/client";

export function useExperimentPolling(experimentId: string) {
  return useQuery({
    queryKey: ["experiment-status", experimentId],
    queryFn: () => getExperimentStatus(experimentId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "running" || status === "queued" ? 3000 : false;
    },
    enabled: Boolean(experimentId),
  });
}
