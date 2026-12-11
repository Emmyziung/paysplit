import type { SalaryDeposit } from "@paysplit/contracts/salary-account";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { formatNaira } from "../destinations/money";
import { formatSalaryDate } from "./salary-summary";
import styles from "./deposit-activity.module.css";

export function DepositActivity({ deposits, mode = "deposits", unavailable = false }: {
  deposits: readonly SalaryDeposit[]; mode?: "recent" | "deposits"; unavailable?: boolean;
}) {
  const recent = mode === "recent";
  return (
    <div className={styles.frame}>
      <table className={styles.table} aria-label={recent ? "Recent activity" : "Confirmed deposits"}>
        <thead>
          <tr>
            <th scope="col">{recent ? "Destination / Rule" : "Deposit"}</th>
            <th scope="col">{recent ? "Category" : "Reference"}</th>
            <th scope="col">Date</th>
            <th scope="col">Status</th>
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          {deposits.map((deposit) => {
            const type = deposit.classification === "salary" ? "Salary received" : "Transfer received";
            return (
              <tr key={deposit.id} id={recent ? undefined : `deposit-${deposit.id}`}>
                <th scope="row">
                  <span className={styles.incoming} aria-hidden="true">↙</span>
                  {recent ? <Link className="text-link" href="/salary-account#confirmed-deposits">{type}</Link> : type}
                </th>
                <td>{recent ? <span className={styles.category}>Deposit</span> : <span className={styles.reference}>{deposit.reference}</span>}</td>
                <td><time dateTime={deposit.paidAt}>{formatSalaryDate(deposit.paidAt)}</time></td>
                <td><span className={styles.status}>{deposit.splitQueued ? "Split queued" : "Confirmed"}</span></td>
                <td className={styles.amount}>+{formatNaira(deposit.amountMinor)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {deposits.length === 0 && (
        <div className={styles.empty}>
          <p>{unavailable ? "Activity unavailable" : recent ? "No activity yet" : "No confirmed deposits yet"}</p>
          {recent && !unavailable && <span>Activities will be displayed here.</span>}
        </div>
      )}
    </div>
  );
}
