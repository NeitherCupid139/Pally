export function Probe(props: { x: number }) {
	const y = (props.x as number) * 2;
	return <View style={{ gap: y }}>{props.x}</View>;
}
