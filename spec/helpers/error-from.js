/** Capture one failure for multiple diagnostic assertions; never swallow success. */
export function errorFrom(action)
{
	try
	{
		action();
	}
	catch(error)
	{
		return error;
	}

	throw new Error('Expected the action to throw');
}
