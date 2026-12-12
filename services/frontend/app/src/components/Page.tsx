import type React from "react";
import styles from "./Page.module.scss";
import LegalLinks from "./LegalLinks";

interface IPage
{
	children: React.ReactNode;
	extraStyling?: string;
}

export default function Page( { children, extraStyling="" } : IPage )
{
	return (
		<div className={styles.pageWrapper}>
			<div className={`${styles.page} ${extraStyling}`}>
				{children}
			</div>
			<LegalLinks />
		</div>
	);
}
