import * as React from "react";
import { cn } from "@/lib/utils";

/** مستطيل رمادي متحرك لحالة التحميل. للمعاينة فقط، لا يحمل معنى للقارئ الشاشي. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div aria-hidden="true" className={cn("skeleton rounded-md", className)} {...props} />;
}

export { Skeleton };