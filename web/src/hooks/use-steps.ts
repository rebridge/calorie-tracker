import { DeleteStepsResponseSchema, PutStepsResponseSchema, type PutStepsRequest } from "@calorie-tracker/shared";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiDelete, apiPut } from "@/lib/api";
import { useInvalidateDay } from "@/hooks/use-edit-entries";

/** Sets or replaces a day's step count. `date` is YYYY-MM-DD or "today". The response carries the calorie estimate. */
export function useSaveSteps(date: string) {
  const invalidateDay = useInvalidateDay();
  return useMutation({
    mutationFn: (body: PutStepsRequest) => apiPut(`/api/steps/${date}`, body, PutStepsResponseSchema),
    onSuccess: invalidateDay,
    onError: (err: Error) => toast.error(`Couldn't save steps: ${err.message}`),
  });
}

export function useDeleteSteps(date: string) {
  const invalidateDay = useInvalidateDay();
  return useMutation({
    mutationFn: () => apiDelete(`/api/steps/${date}`, DeleteStepsResponseSchema),
    onSuccess: invalidateDay,
    onError: (err: Error) => toast.error(`Couldn't delete steps: ${err.message}`),
  });
}
