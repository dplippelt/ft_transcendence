import { Link } from "react-router-dom";
import { RoutePath } from "../utils/utils";
import styles from "./LegalLinks.module.scss";

export default function LegalLinks()
{
	return (
		<div className={styles.legalLinks}>
			<Link className={styles.link} to={RoutePath.privacy}>Privacy</Link>
			<span aria-hidden="true">·</span>
			<Link className={styles.link} to={RoutePath.terms}>Terms</Link>
		</div>
	);
}
