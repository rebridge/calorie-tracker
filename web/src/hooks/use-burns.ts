import { DeleteBurnResponseSchema, PutBurnResponseSchema, type PutBurnRequest } from "@calorie-tracker/shared";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiDelete, apiPut } from "@/lib/api";
import { useInvalidateDay } from "@/hooks/use-edit-entries";

/** Sets or replaces a day's total calories burned. `date` is YYYY-MM-DD or "today". */
export function useSaveBurn(date: string) {
  const invalidateDay = useInvalidateDay();
  return useMutation({
    mutationFn: (body: PutBurnRequest) => apiPut(`/api/burns/${date}`, body, PutBurnResponseSchema),
    onSuccess: invalidateDay,
    onError: (err: Error) => toast.error(`Couldn't save calories burned: ${err.message}`),
  });
}

export function useDeleteBurn(date: string) {
  const invalidateDay = useInvalidateDay();
  return useMutation({
    mutationFn: () => apiDelete(`/api/burns/${date}`, DeleteBurnResponseSchema),
    onSuccess: invalidateDay,
    onError: (err: Error) => toast.error(`Couldn't delete calories burned: ${err.message}`),
  });
}
